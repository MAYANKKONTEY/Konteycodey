/**
 * Where the optional AI assistant can send requests. Kept free of schema and
 * network code so Settings and the page script stay small.
 *
 * - `anthropic`: Claude with the user's own Anthropic key (paid).
 * - Free cloud providers with an OpenAI-compatible chat API (Groq, Google
 *   Gemini, OpenRouter). Each answered a CORS preflight from a
 *   chrome-extension:// origin when checked on 2026-12-11, so they need no
 *   browser permission, like Anthropic. Free-tier terms are the providers'
 *   own, as stated in their docs on that date.
 * - Local servers on the user's computer (Ollama, LM Studio): free, no key,
 *   nothing leaves the machine. They need an optional host permission for
 *   localhost, asked for when the user saves the address.
 * - `custom`: any other OpenAI-compatible address the user enters (HTTPS,
 *   or http only on this computer). Asks for permission for that one origin.
 *
 * No model IDs are listed here for the OpenAI-compatible providers: models
 * change often, so the list is read from the provider's own /models endpoint
 * with the user's key.
 */

import { AI_PROVIDER_IDS, DEFAULT_AI_PROVIDER, type AiProviderId } from './ai-provider-ids';

export { AI_PROVIDER_IDS, DEFAULT_AI_PROVIDER, type AiProviderId };

export type AiProviderGroup = 'free' | 'local' | 'other' | 'paid';

export interface AiProviderInfo {
  id: AiProviderId;
  name: string;
  /** Wire format: Anthropic Messages API or OpenAI-style chat completions. */
  api: 'anthropic' | 'openai';
  group: AiProviderGroup;
  /** Default API address (OpenAI-compatible base, ending before /chat/completions). */
  baseUrl: string;
  /** The user may change the address (local servers on another port, custom). */
  editableUrl: boolean;
  /** required: a key must be saved; optional: sent when saved; none: no key field. */
  key: 'required' | 'optional' | 'none';
  /** Where to create a key, when one is needed. */
  keyUrl: string | null;
  /** One line on cost, shown in Settings. */
  cost: string;
  /** Extra setup the user must do, shown in Settings. */
  setup: string | null;
}

export const AI_PROVIDERS: Record<AiProviderId, AiProviderInfo> = {
  groq: {
    id: 'groq',
    name: 'Groq',
    api: 'openai',
    group: 'free',
    baseUrl: 'https://api.groq.com/openai/v1',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://console.groq.com/keys',
    cost: 'Free tier with rate limits set by Groq; a payment method is needed only to upgrade.',
    setup: null,
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    api: 'openai',
    group: 'free',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://aistudio.google.com/apikey',
    cost: 'Free tier for some models, with limits set by Google. Google says it may use free-tier requests to improve its products.',
    setup: null,
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai',
    group: 'free',
    baseUrl: 'https://openrouter.ai/api/v1',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://openrouter.ai/settings/keys',
    cost: 'Models whose names end in “:free” cost nothing (20 requests a minute; 50 a day until you have bought credits). Other models are paid.',
    setup: null,
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (on this computer)',
    api: 'openai',
    group: 'local',
    baseUrl: 'http://localhost:11434/v1',
    editableUrl: true,
    key: 'none',
    keyUrl: null,
    cost: 'Free. Runs on your own computer; nothing leaves it.',
    setup:
      'Ollama refuses requests from browser extensions unless you allow them: set the environment variable OLLAMA_ORIGINS to chrome-extension://* and restart Ollama. Then download a model, for example with “ollama pull” in a terminal.',
  },
  lmstudio: {
    id: 'lmstudio',
    name: 'LM Studio (on this computer)',
    api: 'openai',
    group: 'local',
    baseUrl: 'http://localhost:1234/v1',
    editableUrl: true,
    key: 'none',
    keyUrl: null,
    cost: 'Free. Runs on your own computer; nothing leaves it.',
    setup: 'In LM Studio, load a model and start the local server. If requests are refused, turn on “Enable CORS” in its server settings.',
  },
  custom: {
    id: 'custom',
    name: 'Other OpenAI-compatible API',
    api: 'openai',
    group: 'other',
    baseUrl: '',
    editableUrl: true,
    key: 'optional',
    keyUrl: null,
    cost: 'Depends on the service you enter.',
    setup: 'Enter the API address up to “/v1” (the part before “/chat/completions”). HTTPS only, except on this computer.',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    api: 'anthropic',
    group: 'paid',
    baseUrl: 'https://api.anthropic.com',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://platform.claude.com/settings/keys',
    cost: 'Paid: billed to your Anthropic account per request.',
    setup: null,
  },
};

export const AI_PROVIDER_GROUPS: Array<{ group: AiProviderGroup; label: string }> = [
  { group: 'free', label: 'Free with your own free key' },
  { group: 'local', label: 'Free on your computer (no key)' },
  { group: 'other', label: 'Other' },
  { group: 'paid', label: 'Paid' },
];

/** Default for new installs: a free provider. Earlier installs that used Claude are kept on it (see the update migration). */
export function aiProvider(id: string): AiProviderInfo {
  return AI_PROVIDERS[(AI_PROVIDER_IDS as readonly string[]).includes(id) ? (id as AiProviderId) : DEFAULT_AI_PROVIDER];
}

const LOOPBACK = new Set(['localhost', '127.0.0.1']);

export type BaseUrlCheck = { ok: true; url: string; local: boolean; origin: string } | { ok: false; error: string };

/**
 * Validates an API address the user typed. HTTPS everywhere; plain http only
 * for this computer (localhost / 127.0.0.1), where traffic never leaves the
 * machine. No user name or password in the address, no query or fragment.
 */
export function checkBaseUrl(input: string): BaseUrlCheck {
  const raw = input.trim();
  if (!raw) return { ok: false, error: 'Enter the API address.' };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: 'This is not a valid address. It should look like https://example.com/v1.' };
  }
  const local = LOOPBACK.has(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
    return { ok: false, error: 'Use an https:// address. Plain http:// is allowed only for localhost or 127.0.0.1.' };
  }
  if (u.username || u.password) return { ok: false, error: 'Leave the user name and password out of the address; put a key in the key field.' };
  if (u.search || u.hash) return { ok: false, error: 'Leave out anything after “?” or “#”.' };
  const path = u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  return { ok: true, url: `${u.origin}${path}`, local, origin: u.origin };
}

/**
 * The host-permission pattern Chrome needs for an address. Match patterns
 * have no port, so one grant covers every port on that host.
 */
export function originPattern(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}

/** Optional host permissions the manifest declares for AI addresses (granted one origin at a time, on request). */
export const AI_OPTIONAL_HOST_PERMISSIONS = ['http://localhost/*', 'http://127.0.0.1/*', 'https://*/*'];

/** Whether the provider's requests need a host permission (the free cloud providers and Anthropic allow extension origins). */
export function needsHostPermission(p: AiProviderInfo): boolean {
  return p.editableUrl;
}

/**
 * Local servers serve the OpenAI-compatible API under /v1. When the user types
 * just the server (http://localhost:11434), add /v1 for them.
 */
export function withDefaultPath(p: AiProviderInfo, url: string): string {
  if (!p.baseUrl.endsWith('/v1')) return url;
  try {
    const u = new URL(url);
    return u.pathname === '/' || u.pathname === '' ? `${u.origin}/v1` : url;
  } catch {
    return url;
  }
}

/** The address requests go to: the saved one for editable providers, else the built-in one. */
export function effectiveBaseUrl(p: AiProviderInfo, saved: Partial<Record<string, string>>): string {
  if (!p.editableUrl) return p.baseUrl;
  return saved[p.id]?.trim() || p.baseUrl;
}
