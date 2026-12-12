/**
 * Keys for every AI provider, and the Anthropic API client (Claude with the
 * user's own key). The OpenAI-compatible providers are in ./openai.ts.
 *
 * - Keys live in the extension's IndexedDB `secrets` table, like the
 *   GitHub token: never in source, settings, backups or GitHub.
 * - Requests go straight from the dashboard to https://api.anthropic.com.
 *   There is no konteyCodey server. Anthropic's API allows browser origins
 *   (CORS), so no extra browser permission is needed.
 * - The SDK is loaded only when the assistant is used.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { AI_MAX_TOKENS, SERVER_FALLBACK_BETA, aiModel, type AiEffort, type AiModelId, type AiPrompt } from '../core/ai';
import type { AiProviderId } from '../core/ai-providers';
import { db } from '../db/database';
import { AiError, type AiAnswer } from './errors';

export { AiError, type AiAnswer, type AiErrorKind } from './errors';

/** Anthropic's key keeps its original name, so keys saved before 0.4 still work. */
function keyId(provider: AiProviderId): string {
  return provider === 'anthropic' ? 'anthropic.apiKey' : `ai.${provider}.apiKey`;
}

export async function getAiKey(provider: AiProviderId = 'anthropic'): Promise<string | null> {
  const row = await db.secrets.get(keyId(provider));
  return typeof row?.value === 'string' && row.value ? row.value : null;
}

export async function saveAiKey(key: string, provider: AiProviderId = 'anthropic'): Promise<void> {
  const k = key.trim();
  if (!k) throw new AiError('no_key', 'Enter an API key.');
  if (/\s/.test(k) || k.length > 500) throw new AiError('no_key', 'This does not look like an API key: it has spaces or is too long.');
  await db.secrets.put({ key: keyId(provider), value: k });
}

export async function deleteAiKey(provider: AiProviderId = 'anthropic'): Promise<void> {
  await db.secrets.delete(keyId(provider));
}

type Sdk = typeof import('@anthropic-ai/sdk');

export interface ClientOptions {
  apiKey: string;
  /** For tests: a fetch implementation instead of the network. */
  fetch?: typeof fetch;
}

async function makeClient(opts: ClientOptions): Promise<{ sdk: Sdk; client: Anthropic }> {
  const sdk = await import('@anthropic-ai/sdk');
  const client = new sdk.default({
    apiKey: opts.apiKey,
    // The key is the user's own and stays in their browser; this flag only
    // acknowledges that the request is made from a browser context.
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
  return { sdk, client };
}

/** Turns SDK errors into short messages for the dashboard. */
export function toAiError(e: unknown, sdk: Sdk, model?: string): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof sdk.APIConnectionError) return new AiError('network', 'Could not reach api.anthropic.com. Check your connection and try again.');
  if (e instanceof sdk.AuthenticationError) return new AiError('auth', 'Anthropic rejected the API key. Check or replace it in Settings.');
  if (e instanceof sdk.PermissionDeniedError) return new AiError('auth', `This API key is not allowed to make this request${model ? ` with ${model}` : ''}.`);
  if (e instanceof sdk.NotFoundError) return new AiError('model', `The model${model ? ` ${model}` : ''} is not available to this API key. Choose another model in Settings.`);
  if (e instanceof sdk.RateLimitError) return new AiError('rate_limit', 'Your Anthropic account hit a rate limit. Wait a minute and try again.');
  if (e instanceof sdk.APIError) {
    if (e.status === 529 || (e.status !== undefined && e.status >= 500)) {
      return new AiError('overloaded', 'Anthropic’s API is overloaded or had an error. Try again shortly.');
    }
    if (e.status === 400 || e.status === 413) return new AiError('bad_request', `Anthropic rejected the request: ${e.message}`);
  }
  return new AiError('other', e instanceof Error ? e.message : 'The request failed.');
}

/** Checks a key without spending tokens (lists models). */
export async function checkAiKey(opts: ClientOptions): Promise<void> {
  const { sdk, client } = await makeClient(opts);
  try {
    await client.models.list({ limit: 1 });
  } catch (e) {
    throw toAiError(e, sdk);
  }
}

export interface AiRequest extends AiPrompt {
  model: AiModelId;
  effort: AiEffort;
}

/** The exact request body, so tests and the preview agree on what is sent. */
export function requestParams(req: AiRequest) {
  const fallback = aiModel(req.model)?.serverFallback ?? false;
  return {
    model: req.model,
    max_tokens: AI_MAX_TOKENS,
    system: req.system,
    messages: [{ role: 'user' as const, content: req.user }],
    // Thinking is adaptive by default on these models; effort is the only dial.
    output_config: { effort: req.effort },
    ...(fallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: 'default' as const } : {}),
  };
}

export async function runAi(req: AiRequest, opts: ClientOptions): Promise<AiAnswer> {
  const { sdk, client } = await makeClient(opts);
  let msg: Anthropic.Beta.BetaMessage;
  try {
    msg = await client.beta.messages.create(requestParams(req));
  } catch (e) {
    throw toAiError(e, sdk, req.model);
  }
  // A decline arrives as a normal response. Nothing from it is kept.
  if (msg.stop_reason === 'refusal') {
    const category = msg.stop_details?.category;
    throw new AiError('refusal', `Claude declined this request${category ? ` (${category})` : ''}. Nothing was saved.`);
  }
  const text = msg.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('\n\n')
    .trim();
  if (!text) throw new AiError('empty', 'The answer contained no text. Nothing was saved.');
  return {
    text,
    model: msg.model,
    fellBack: (msg.usage.iterations ?? []).some((i) => i.type === 'fallback_message'),
    truncated: msg.stop_reason === 'max_tokens',
    inputTokens: msg.usage.input_tokens ?? null,
    outputTokens: msg.usage.output_tokens ?? null,
  };
}
