/**
 * Sends one prompt to the provider chosen in Settings and says where it
 * went. The Anthropic SDK is loaded only when Claude is the provider.
 */
import type { AiEffort, AiPrompt } from '../core/ai';
import { aiProvider, effectiveBaseUrl, needsHostPermission, originPattern, type AiProviderInfo } from '../core/ai-providers';
import type { Settings } from '../core/settings';
import { AiError, type AiAnswer } from './errors';
import { listModels, runOpenAi, type ModelInfo, type OpenAiEndpoint } from './openai';

export interface AiTarget {
  provider: AiProviderInfo;
  /** Where requests go (the API base address). */
  baseUrl: string;
  /** The model chosen in Settings ('' when none is chosen yet). */
  model: string;
  /** Claude's effort setting; null for other providers. */
  effort: AiEffort | null;
}

export function aiTarget(settings: Pick<Settings, 'aiProvider' | 'aiModel' | 'aiEffort' | 'aiModels' | 'aiUrls'>): AiTarget {
  const provider = aiProvider(settings.aiProvider);
  if (provider.api === 'anthropic') return { provider, baseUrl: provider.baseUrl, model: settings.aiModel, effort: settings.aiEffort };
  return { provider, baseUrl: effectiveBaseUrl(provider, settings.aiUrls), model: settings.aiModels[provider.id]?.trim() ?? '', effort: null };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Whether Chrome lets the dashboard reach this address (only local and custom addresses need asking). */
export async function hasAddressPermission(target: AiTarget): Promise<boolean> {
  if (!needsHostPermission(target.provider)) return true;
  const pattern = originPattern(target.baseUrl);
  if (!pattern) return false;
  try {
    return await browser.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/** Asks Chrome for access to one address. Must run from a click. */
export async function requestAddressPermission(baseUrl: string): Promise<boolean> {
  const pattern = originPattern(baseUrl);
  if (!pattern) return false;
  try {
    return await browser.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}

export interface RunOptions {
  apiKey: string | null;
  fetch?: typeof fetch;
}

function endpoint(target: AiTarget, opts: RunOptions): OpenAiEndpoint {
  return {
    baseUrl: target.baseUrl,
    apiKey: opts.apiKey,
    providerName: target.provider.name,
    providerId: target.provider.id,
    local: target.provider.group === 'local' || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(target.baseUrl),
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  };
}

function checkReady(target: AiTarget, opts: RunOptions): void {
  if (target.provider.key === 'required' && !opts.apiKey) throw new AiError('no_key', `Add your ${target.provider.name} API key in Settings first.`);
  if (!target.baseUrl) throw new AiError('other', `Enter the API address for ${target.provider.name} in Settings first.`);
}

export async function runPrompt(target: AiTarget, prompt: AiPrompt, opts: RunOptions): Promise<AiAnswer> {
  checkReady(target, opts);
  if (target.provider.api === 'anthropic') {
    const { runAi } = await import('./client');
    const { aiModel } = await import('../core/ai-options');
    const model = aiModel(target.model);
    if (!model) throw new AiError('model', 'Choose a Claude model in Settings.');
    return runAi({ ...prompt, model: model.id, effort: target.effort ?? 'medium' }, { apiKey: opts.apiKey! });
  }
  if (!(await hasAddressPermission(target))) {
    throw new AiError('permission', `konteyCodey is not allowed to reach ${hostOf(target.baseUrl)} yet. Open Settings and press “Allow and check” next to the address.`);
  }
  return runOpenAi(endpoint(target, opts), target.model, prompt);
}

/** Checks the key and address by listing models (no text is generated). Returns the models for OpenAI-compatible providers. */
export async function checkTarget(target: AiTarget, opts: RunOptions): Promise<ModelInfo[] | null> {
  checkReady(target, opts);
  if (target.provider.api === 'anthropic') {
    const { checkAiKey } = await import('./client');
    await checkAiKey({ apiKey: opts.apiKey!, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
    return null;
  }
  if (!(await hasAddressPermission(target))) throw new AiError('permission', `konteyCodey is not allowed to reach ${hostOf(target.baseUrl)}.`);
  return listModels(endpoint(target, opts));
}
