/**
 * OpenAI-compatible chat API ("POST {base}/chat/completions", "GET
 * {base}/models"), used by the free providers (Groq, Google Gemini,
 * OpenRouter), local servers (Ollama, LM Studio) and any custom address.
 *
 * - Requests go straight from the dashboard to the address the user chose.
 *   There is no konteyCodey server.
 * - The key, when there is one, is sent only as "Authorization: Bearer" to
 *   that address. No other headers identify the user or the extension.
 * - Nothing in an answer is executed. Text is returned for the safe Markdown
 *   renderer.
 */
import { AiError, type AiAnswer } from './errors';
import type { AiPrompt } from '../core/ai';

export interface OpenAiEndpoint {
  /** Base address, without a trailing slash (…/v1). */
  baseUrl: string;
  apiKey: string | null;
  /** For messages: "Groq", "Ollama (on this computer)" … */
  providerName: string;
  /** Local server on this computer (changes the hints in error messages). */
  local: boolean;
  /** Provider ID, for provider-specific hints (Ollama's origin setting). */
  providerId: string;
  fetch?: typeof fetch;
  /** Milliseconds before a request is given up. */
  timeoutMs?: number;
}

export interface ModelInfo {
  id: string;
  /** Known to cost nothing (OpenRouter reports prices of "0"); null when the provider does not say. */
  free: boolean | null;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_ERROR_CHARS = 300;

function headers(ep: OpenAiEndpoint, json: boolean): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (json) h['Content-Type'] = 'application/json';
  if (ep.apiKey) h.Authorization = `Bearer ${ep.apiKey}`;
  return h;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** The provider's own error text, if it sent one, cut to a short line. */
function errorText(body: unknown): string | null {
  const pick = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const fromObj = (o: unknown): string | null => {
    if (!o || typeof o !== 'object') return null;
    const r = o as Record<string, unknown>;
    const err = r.error;
    if (err && typeof err === 'object') return pick((err as Record<string, unknown>).message);
    return pick(err) ?? pick(r.message) ?? pick(r.detail);
  };
  const text = Array.isArray(body) ? fromObj(body[0]) : fromObj(body);
  if (!text) return null;
  return text.length > MAX_ERROR_CHARS ? `${text.slice(0, MAX_ERROR_CHARS)}…` : text;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Turns an HTTP failure into a short message for the dashboard. */
export function httpError(status: number, body: unknown, ep: OpenAiEndpoint, model?: string): AiError {
  const said = errorText(body);
  const suffix = said ? ` (${ep.providerName} said: ${said})` : '';
  if (status === 401) return new AiError('auth', `${ep.providerName} rejected the key. Check or replace it in Settings.${suffix}`);
  if (status === 403) {
    if (ep.providerId === 'ollama') {
      return new AiError(
        'auth',
        'Ollama refused the request from the extension. Set the environment variable OLLAMA_ORIGINS to chrome-extension://* and restart Ollama.',
      );
    }
    return new AiError('auth', `${ep.providerName} refused the request${model ? ` for ${model}` : ''}.${suffix}`);
  }
  if (status === 404) {
    return new AiError(
      'model',
      model
        ? `${ep.providerName} did not find the model “${model}”. Choose a model from the list in Settings.${suffix}`
        : `${ep.providerName} has no API at this address. Check it in Settings: OpenAI-compatible addresses usually end in /v1.${suffix}`,
    );
  }
  if (status === 402) return new AiError('rate_limit', `${ep.providerName} needs credits or a plan for this request.${suffix}`);
  if (status === 429) {
    return new AiError('rate_limit', `${ep.providerName} rate limit reached. Free tiers allow only so many requests a minute or a day: wait and try again, or pick another model.${suffix}`);
  }
  if (status >= 500) return new AiError('overloaded', `${ep.providerName} had an error or is busy. Try again shortly.${suffix}`);
  // Google answers a bad or missing key with 400 "API key not valid".
  if (status === 400 && said && /api[ _-]?key/i.test(said)) return new AiError('auth', `${ep.providerName} rejected the key. Check or replace it in Settings.${suffix}`);
  if (status === 400 || status === 413 || status === 422) return new AiError('bad_request', `${ep.providerName} rejected the request.${suffix}`);
  return new AiError('other', `${ep.providerName} answered with status ${status}.${suffix}`);
}

function networkError(ep: OpenAiEndpoint, e: unknown): AiError {
  if (e instanceof DOMException && e.name === 'AbortError') {
    return new AiError('network', `${ep.providerName} took too long to answer. Try again, or pick a smaller or faster model.`);
  }
  if (ep.local) {
    return new AiError(
      'network',
      `Could not reach ${hostOf(ep.baseUrl)}. Is ${ep.providerName.replace(/ \(on this computer\)$/, '')} running, with its server started? Check the address in Settings.`,
    );
  }
  return new AiError('network', `Could not reach ${hostOf(ep.baseUrl)}. Check your connection and the address, then try again.`);
}

async function request(ep: OpenAiEndpoint, path: string, init: RequestInit, model?: string): Promise<unknown> {
  const doFetch = ep.fetch ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ep.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let res: Response;
  try {
    res = await doFetch(`${ep.baseUrl}${path}`, { ...init, signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (e) {
    throw networkError(ep, e);
  } finally {
    clearTimeout(timer);
  }
  const body = await readJson(res);
  if (!res.ok) throw httpError(res.status, body, ep, model);
  return body;
}

/** Google lists models as "models/…"; its chat examples use the bare name. */
function cleanModelId(id: string, providerId: string): string {
  return providerId === 'gemini' ? id.replace(/^models\//, '') : id;
}

/** Lists the models the key can use. Costs nothing: no text is generated. */
export async function listModels(ep: OpenAiEndpoint): Promise<ModelInfo[]> {
  const body = await request(ep, '/models', { method: 'GET', headers: headers(ep, false) });
  const data = body && typeof body === 'object' ? (body as { data?: unknown }).data : null;
  if (!Array.isArray(data)) throw new AiError('other', `${ep.providerName} sent a model list konteyCodey could not read.`);
  const out: ModelInfo[] = [];
  const seen = new Set<string>();
  for (const m of data) {
    if (!m || typeof m !== 'object') continue;
    const raw = (m as { id?: unknown }).id;
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 200) continue;
    const id = cleanModelId(raw.trim(), ep.providerId);
    if (seen.has(id)) continue;
    seen.add(id);
    const pricing = (m as { pricing?: unknown }).pricing;
    let free: boolean | null = null;
    if (pricing && typeof pricing === 'object') {
      const p = pricing as Record<string, unknown>;
      if (typeof p.prompt === 'string' && typeof p.completion === 'string') free = Number(p.prompt) === 0 && Number(p.completion) === 0;
    }
    out.push({ id, free });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** The exact request body, so tests and the preview agree on what is sent. */
export function chatBody(model: string, prompt: AiPrompt) {
  return {
    model,
    messages: [
      { role: 'system' as const, content: prompt.system },
      { role: 'user' as const, content: prompt.user },
    ],
    stream: false,
  };
}

/** Some local reasoning models put their working inside <think> tags; only the answer is kept. */
export function stripThinking(text: string): string {
  return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i, '').trim();
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
      .join('');
  }
  return '';
}

export async function runOpenAi(ep: OpenAiEndpoint, model: string, prompt: AiPrompt): Promise<AiAnswer> {
  if (!model.trim()) throw new AiError('model', `Choose a ${ep.providerName} model in Settings first.`);
  const body = await request(ep, '/chat/completions', { method: 'POST', headers: headers(ep, true), body: JSON.stringify(chatBody(model, prompt)) }, model);
  const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const choice = Array.isArray(obj.choices) ? (obj.choices[0] as Record<string, unknown> | undefined) : undefined;
  const message = choice && typeof choice.message === 'object' && choice.message ? (choice.message as Record<string, unknown>) : {};
  const finish = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;
  if (finish === 'content_filter' || (typeof message.refusal === 'string' && message.refusal.trim())) {
    throw new AiError('refusal', `${ep.providerName} declined this request. Nothing was saved.`);
  }
  const text = stripThinking(contentText(message.content));
  if (!text) throw new AiError('empty', 'The answer contained no text. Nothing was saved.');
  const usage = obj.usage && typeof obj.usage === 'object' ? (obj.usage as Record<string, unknown>) : {};
  const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  return {
    text,
    model: typeof obj.model === 'string' && obj.model.trim() && obj.model.length <= 200 ? cleanModelId(obj.model.trim(), ep.providerId) : model,
    fellBack: false,
    truncated: finish === 'length',
    inputTokens: count(usage.prompt_tokens),
    outputTokens: count(usage.completion_tokens),
  };
}
