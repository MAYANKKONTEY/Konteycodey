import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { AiError } from '../../src/ai/errors';
import { chatBody, listModels, runOpenAi, stripThinking, type OpenAiEndpoint } from '../../src/ai/openai';
import { aiTarget, runPrompt } from '../../src/ai/run';
import { keepClaudeForEarlierUsers } from '../../src/background/migrate';
import { answerSource } from '../../src/core/ai';
import {
  AI_OPTIONAL_HOST_PERMISSIONS,
  AI_PROVIDERS,
  AI_PROVIDER_IDS,
  aiProvider,
  checkBaseUrl,
  effectiveBaseUrl,
  originPattern,
  withDefaultPath,
} from '../../src/core/ai-providers';
import { SETTINGS_KEY, loadSettings, parseSettings } from '../../src/core/settings';
import { listAiResults } from '../../src/db/ai';
import { exportBackup, importBackup, deleteAllData } from '../../src/db/backup';
import { db } from '../../src/db/database';
import { getAiKey, saveAiKey } from '../../src/ai/client';

const PROMPT = { system: 'You are a tutor.', user: 'Explain Two Sum.' };

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {} });
    return respond(url, init ?? {});
  }) as typeof fetch;
  return { fn, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function ep(overrides: Partial<OpenAiEndpoint> = {}): OpenAiEndpoint {
  return { baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk_test', providerName: 'Groq', providerId: 'groq', local: false, ...overrides };
}

describe('provider list', () => {
  it('covers every provider ID, uses HTTPS for cloud providers and plain http only on this computer', () => {
    for (const id of AI_PROVIDER_IDS) {
      const p = AI_PROVIDERS[id];
      expect(p.id).toBe(id);
      if (!p.baseUrl) continue;
      const u = new URL(p.baseUrl);
      if (p.group === 'local') expect(['localhost', '127.0.0.1']).toContain(u.hostname);
      else expect(u.protocol).toBe('https:');
      if (p.keyUrl) expect(p.keyUrl.startsWith('https://')).toBe(true);
    }
    expect(aiProvider('nope').id).toBe('groq');
  });

  it('checks addresses the user types', () => {
    expect(checkBaseUrl('https://example.com/v1/')).toEqual({ ok: true, url: 'https://example.com/v1', local: false, origin: 'https://example.com' });
    expect(checkBaseUrl('http://localhost:11434/v1/chat/completions')).toMatchObject({ ok: true, url: 'http://localhost:11434/v1', local: true });
    expect(checkBaseUrl('http://127.0.0.1:1234/v1')).toMatchObject({ ok: true, local: true });
    expect(checkBaseUrl('http://example.com/v1').ok).toBe(false);
    expect(checkBaseUrl('http://192.168.1.5:11434/v1').ok).toBe(false);
    expect(checkBaseUrl('https://user:pw@example.com/v1').ok).toBe(false);
    expect(checkBaseUrl('https://example.com/v1?key=abc').ok).toBe(false);
    expect(checkBaseUrl('ftp://example.com').ok).toBe(false);
    expect(checkBaseUrl('not a url').ok).toBe(false);
    expect(checkBaseUrl('  ').ok).toBe(false);
  });

  it('adds /v1 when the user types only a local server’s address', () => {
    expect(withDefaultPath(AI_PROVIDERS.ollama, 'http://localhost:11434')).toBe('http://localhost:11434/v1');
    expect(withDefaultPath(AI_PROVIDERS.lmstudio, 'http://127.0.0.1:1234/')).toBe('http://127.0.0.1:1234/v1');
    expect(withDefaultPath(AI_PROVIDERS.ollama, 'http://localhost:11434/v1')).toBe('http://localhost:11434/v1');
    expect(withDefaultPath(AI_PROVIDERS.ollama, 'http://localhost:11434/api/openai')).toBe('http://localhost:11434/api/openai');
    // A custom address is used as typed.
    expect(withDefaultPath(AI_PROVIDERS.custom, 'https://llm.example.com')).toBe('https://llm.example.com');
  });

  it('asks Chrome for one host at a time, and only hosts the manifest allows', () => {
    expect(originPattern('http://localhost:11434/v1')).toBe('http://localhost/*');
    expect(originPattern('https://llm.example.com/v1')).toBe('https://llm.example.com/*');
    expect(originPattern('nonsense')).toBeNull();
    expect(AI_OPTIONAL_HOST_PERMISSIONS).toEqual(['http://localhost/*', 'http://127.0.0.1/*', 'https://*/*']);
  });

  it('uses the saved address only for providers whose address can change', () => {
    expect(effectiveBaseUrl(AI_PROVIDERS.groq, { groq: 'https://evil.example/v1' })).toBe('https://api.groq.com/openai/v1');
    expect(effectiveBaseUrl(AI_PROVIDERS.ollama, {})).toBe('http://localhost:11434/v1');
    expect(effectiveBaseUrl(AI_PROVIDERS.ollama, { ollama: 'http://127.0.0.1:9000/v1' })).toBe('http://127.0.0.1:9000/v1');
    expect(effectiveBaseUrl(AI_PROVIDERS.custom, {})).toBe('');
  });
});

describe('settings', () => {
  it('defaults to a free provider and keeps per-provider models and addresses', () => {
    const s = parseSettings({});
    expect(s.aiEnabled).toBe(false);
    expect(s.aiProvider).toBe('groq');
    expect(s.aiModels).toEqual({});
    expect(s.aiUrls).toEqual({});
    const t = parseSettings({ aiProvider: 'ollama', aiModels: { ollama: 'llama3.2' }, aiUrls: { ollama: 'http://localhost:11434/v1' } });
    expect(aiTarget(t)).toMatchObject({ baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', effort: null });
    expect(parseSettings({ aiProvider: 'made-up' }).aiProvider).toBe('groq');
    // Only known provider IDs and short strings are kept.
    expect(parseSettings({ aiModels: { groq: 'x'.repeat(201) } }).aiModels).toEqual({});
    expect(parseSettings({ aiModels: { 'not-a-provider': 'm' } }).aiModels).toEqual({});
    expect(parseSettings({ aiUrls: ['http://localhost'] }).aiUrls).toEqual({});
    expect(parseSettings({ aiUrls: { custom: 7 } }).aiUrls).toEqual({});
    expect(aiTarget(parseSettings({ aiProvider: 'anthropic' }))).toMatchObject({ model: 'claude-opus-5-5', effort: 'medium' });
  });
});

describe('OpenAI-compatible client', () => {
  it('lists models, cleans Google’s "models/" prefix and reads OpenRouter prices', async () => {
    const { fn, calls } = fakeFetch(() => json({ data: [{ id: 'models/gemini-2.5-flash' }, { id: 'models/gemini-2.5-flash' }, { id: 7 }, { id: 'gemma' }] }));
    const models = await listModels(ep({ fetch: fn, providerId: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }));
    expect(models).toEqual([
      { id: 'gemini-2.5-flash', free: null },
      { id: 'gemma', free: null },
    ]);
    expect(calls[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/models');
    expect(calls[0]!.init.method).toBe('GET');

    const or = fakeFetch(() =>
      json({ data: [{ id: 'paid/model', pricing: { prompt: '0.000001', completion: '0.000002' } }, { id: 'meta/llama:free', pricing: { prompt: '0', completion: '0' } }] }),
    );
    expect(await listModels(ep({ fetch: or.fn, providerId: 'openrouter' }))).toEqual([
      { id: 'meta/llama:free', free: true },
      { id: 'paid/model', free: false },
    ]);
  });

  it('sends the prompt with the key as a bearer token, no cookies and no referrer', async () => {
    const { fn, calls } = fakeFetch(() =>
      json({ model: 'llama-3.3-70b-versatile', choices: [{ message: { content: '**Answer**' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 3 } }),
    );
    const answer = await runOpenAi(ep({ fetch: fn }), 'llama-3.3-70b-versatile', PROMPT);
    expect(answer).toEqual({ text: '**Answer**', model: 'llama-3.3-70b-versatile', fellBack: false, truncated: false, inputTokens: 12, outputTokens: 3 });
    const { url, init } = calls[0]!;
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer gsk_test');
    expect(JSON.parse(String(init.body))).toEqual(chatBody('llama-3.3-70b-versatile', PROMPT));
  });

  it('sends no Authorization header when there is no key (local servers)', async () => {
    const { fn, calls } = fakeFetch(() => json({ choices: [{ message: { content: [{ type: 'text', text: 'Hi' }] }, finish_reason: 'length' }] }));
    const answer = await runOpenAi(ep({ fetch: fn, apiKey: null, local: true, providerId: 'ollama', providerName: 'Ollama (on this computer)' }), 'llama3.2', PROMPT);
    expect(answer).toMatchObject({ text: 'Hi', model: 'llama3.2', truncated: true, inputTokens: null, outputTokens: null });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('says when an address has no API (a missing /v1, for example)', async () => {
    const { fn } = fakeFetch(() => new Response('404 page not found', { status: 404 }));
    await expect(listModels(ep({ fetch: fn, local: true, providerId: 'ollama', providerName: 'Ollama (on this computer)' }))).rejects.toThrow('usually end in /v1');
  });

  it('drops a reasoning model’s <think> block', async () => {
    expect(stripThinking('<think>\nhmm\n</think>\n\nThe answer.')).toBe('The answer.');
    expect(stripThinking('No thinking here.')).toBe('No thinking here.');
    const { fn } = fakeFetch(() => json({ choices: [{ message: { content: '<think>x</think>' }, finish_reason: 'stop' }] }));
    await expect(runOpenAi(ep({ fetch: fn }), 'm', PROMPT)).rejects.toMatchObject({ kind: 'empty' });
  });

  it('turns failures into short, specific messages', async () => {
    const fail = async (status: number, body: unknown, overrides: Partial<OpenAiEndpoint> = {}) => {
      const { fn } = fakeFetch(() => json(body, status));
      return runOpenAi(ep({ fetch: fn, ...overrides }), 'm', PROMPT).then(
        () => null,
        (e: unknown) => e as AiError,
      );
    };
    expect(await fail(401, { error: { message: 'Invalid API Key' } })).toMatchObject({ kind: 'auth' });
    expect((await fail(401, { error: { message: 'Invalid API Key' } }))!.message).toContain('Groq said: Invalid API Key');
    expect((await fail(403, {}, { providerId: 'ollama', providerName: 'Ollama (on this computer)', local: true }))!.message).toContain('OLLAMA_ORIGINS');
    expect(await fail(404, {})).toMatchObject({ kind: 'model' });
    expect((await fail(404, {}))!.message).toContain('did not find the model “m”');
    // Google answers a bad key with 400.
    expect(await fail(400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }])).toMatchObject({ kind: 'auth' });
    expect(await fail(429, { error: 'slow down' })).toMatchObject({ kind: 'rate_limit' });
    expect(await fail(402, {})).toMatchObject({ kind: 'rate_limit' });
    expect(await fail(503, {})).toMatchObject({ kind: 'overloaded' });
    expect(await fail(400, {})).toMatchObject({ kind: 'bad_request' });
    expect(await fail(200, { choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] })).toMatchObject({ kind: 'refusal' });
    const long = await fail(500, { error: { message: 'x'.repeat(1000) } });
    expect(long!.message.length).toBeLessThan(500);

    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(runOpenAi(ep({ fetch: down, local: true, providerName: 'LM Studio (on this computer)', baseUrl: 'http://localhost:1234/v1' }), 'm', PROMPT)).rejects.toThrow(
      'Is LM Studio running',
    );
    await expect(runOpenAi(ep({ fetch: down }), 'm', PROMPT)).rejects.toMatchObject({ kind: 'network' });
    await expect(runOpenAi(ep({ fetch: down }), '  ', PROMPT)).rejects.toMatchObject({ kind: 'model' });
  });

  it('gives up on a request that takes too long', async () => {
    const hang = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
    await expect(runOpenAi(ep({ fetch: hang, timeoutMs: 20 }), 'm', PROMPT)).rejects.toThrow('took too long');
  });
});

describe('running a prompt', () => {
  let granted: string[] = [];
  beforeEach(() => {
    fakeBrowser.reset();
    granted = [];
    (fakeBrowser as unknown as { permissions: object }).permissions = {
      contains: vi.fn(async ({ origins }: { origins: string[] }) => origins.every((o) => granted.includes(o))),
    };
  });

  it('needs a key for cloud providers and permission for local or custom addresses', async () => {
    const { fn, calls } = fakeFetch(() => json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }));
    const groq = aiTarget(parseSettings({ aiProvider: 'groq', aiModels: { groq: 'llama-3.1-8b-instant' } }));
    await expect(runPrompt(groq, PROMPT, { apiKey: null, fetch: fn })).rejects.toMatchObject({ kind: 'no_key' });
    expect((await runPrompt(groq, PROMPT, { apiKey: 'gsk_x', fetch: fn })).text).toBe('ok');

    const ollama = aiTarget(parseSettings({ aiProvider: 'ollama', aiModels: { ollama: 'llama3.2' } }));
    await expect(runPrompt(ollama, PROMPT, { apiKey: null, fetch: fn })).rejects.toMatchObject({ kind: 'permission' });
    granted = ['http://localhost/*'];
    expect((await runPrompt(ollama, PROMPT, { apiKey: null, fetch: fn })).text).toBe('ok');

    const custom = aiTarget(parseSettings({ aiProvider: 'custom', aiModels: { custom: 'm' } }));
    await expect(runPrompt(custom, PROMPT, { apiKey: null, fetch: fn })).rejects.toThrow('Enter the API address');
    expect(calls.map((c) => c.url)).toEqual(['https://api.groq.com/openai/v1/chat/completions', 'http://localhost:11434/v1/chat/completions']);
  });
});

describe('answers and keys', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('labels where an answer came from', () => {
    expect(answerSource({ provider: 'anthropic', model: 'claude-opus-5-5' })).toBe('Claude Opus 5.5');
    expect(answerSource({ provider: 'groq', model: 'llama-3.3-70b-versatile' })).toBe('Groq · llama-3.3-70b-versatile');
    expect(answerSource({ provider: 'ollama', model: 'llama3.2' })).toBe('Ollama · llama3.2');
  });

  it('keeps one key per provider, never in backups', async () => {
    await saveAiKey('sk-ant-1', 'anthropic');
    await saveAiKey('gsk_2', 'groq');
    expect(await getAiKey('anthropic')).toBe('sk-ant-1');
    expect(await getAiKey('groq')).toBe('gsk_2');
    expect(await getAiKey('gemini')).toBeNull();
    const backup = JSON.stringify(await exportBackup());
    expect(backup).not.toContain('sk-ant-1');
    expect(backup).not.toContain('gsk_2');
  });

  it('reads answers saved before providers existed as Claude answers', async () => {
    const old = {
      id: 'ai1',
      questionId: null,
      solutionId: null,
      task: 'weekly',
      requestedModel: 'claude-opus-5-5',
      model: 'claude-opus-5-5',
      fellBack: false,
      effort: 'medium',
      text: 'Old answer',
      truncated: false,
      inputTokens: 1,
      outputTokens: 1,
      createdAt: '2026-11-01T00:00:00.000Z',
    };
    await db.aiResults.add(old as never);
    expect((await listAiResults(null))[0]!.provider).toBe('anthropic');

    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    await deleteAllData();
    expect((await importBackup(backup)).ok).toBe(true);
    expect((await listAiResults(null))[0]).toMatchObject({ provider: 'anthropic', text: 'Old answer' });
  });

  it('keeps earlier Claude users on Claude after the update, and leaves everyone else on the free default', async () => {
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { aiEnabled: true } });
    expect(await keepClaudeForEarlierUsers()).toBe(true);
    expect((await loadSettings()).aiProvider).toBe('anthropic');
    expect(await keepClaudeForEarlierUsers()).toBe(false); // already chosen

    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { aiEnabled: false } });
    expect(await keepClaudeForEarlierUsers()).toBe(false);
    expect((await loadSettings()).aiProvider).toBe('groq');

    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { theme: 'dark' } });
    await saveAiKey('sk-ant-1', 'anthropic');
    expect(await keepClaudeForEarlierUsers()).toBe(true);
  });
});
