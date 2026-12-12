/**
 * Settings → AI assistant. Optional and off by default. The user picks where
 * requests go: a free cloud provider with their own free key, a local server
 * on their computer, any OpenAI-compatible address, or Claude.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { deleteAiKey, getAiKey, saveAiKey } from '../ai/client';
import { aiTarget, checkTarget, hasAddressPermission, hostOf, requestAddressPermission } from '../ai/run';
import type { ModelInfo } from '../ai/openai';
import { AI_EFFORTS, AI_EFFORT_LABELS, AI_MODELS, aiModel } from '../core/ai';
import { AI_PROVIDER_GROUPS, AI_PROVIDER_IDS, AI_PROVIDERS, checkBaseUrl, effectiveBaseUrl, withDefaultPath, type AiProviderId } from '../core/ai-providers';
import type { Settings } from '../core/settings';
import { Button, Card, Field, Input, SectionTitle, Select } from '../ui/components';

type Save = (patch: Partial<Settings>) => Promise<void>;
type Status = { ok: boolean; text: string } | null;

function message(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

export function AiSettings({ settings, save }: { settings: Settings; save: Save }) {
  const provider = AI_PROVIDERS[settings.aiProvider];
  const target = useMemo(() => aiTarget(settings), [settings]);
  const savedKey = useLiveQuery(() => (provider.key === 'none' ? Promise.resolve(null) : getAiKey(provider.id)), [provider.id], undefined);
  const [keyDraft, setKeyDraft] = useState('');
  const [urlDraft, setUrlDraft] = useState(effectiveBaseUrl(provider, settings.aiUrls));
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [freeOnly, setFreeOnly] = useState(true);
  const [modelDraft, setModelDraft] = useState(settings.aiModels[provider.id] ?? '');
  const [allowed, setAllowed] = useState<boolean | null>(null);

  // A different provider starts with its own address, model and a clean slate.
  useEffect(() => {
    setUrlDraft(effectiveBaseUrl(provider, settings.aiUrls));
    setModelDraft(settings.aiModels[provider.id] ?? '');
    setModels(null);
    setStatus(null);
    setKeyDraft('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider.id]);

  useEffect(() => {
    let live = true;
    void hasAddressPermission(target).then((ok) => live && setAllowed(ok));
    return () => {
      live = false;
    };
  }, [target]);

  const fallback = aiModel(settings.aiModel)?.serverFallback ?? false;
  const hasPricing = models?.some((m) => m.free !== null) ?? false;
  const shownModels = models && hasPricing && freeOnly ? models.filter((m) => m.free) : models;

  async function check(apiKey: string | null, t = target) {
    setBusy(true);
    setStatus(null);
    try {
      const list = await checkTarget(t, { apiKey });
      if (list) {
        setModels(list);
        const free = list.filter((m) => m.free).length;
        setStatus({
          ok: true,
          text: `${provider.name} answered: ${list.length} model${list.length === 1 ? '' : 's'} available${list.some((m) => m.free !== null) ? `, ${free} free` : ''}. Choose one below.`,
        });
      } else {
        setStatus({ ok: true, text: `${provider.name} accepted the key.` });
      }
    } catch (e) {
      setStatus({ ok: false, text: message(e, 'The check failed.') });
    } finally {
      setBusy(false);
    }
  }

  async function onSaveKey() {
    setStatus(null);
    try {
      await saveAiKey(keyDraft, provider.id);
      const key = keyDraft.trim();
      setKeyDraft('');
      setStatus({ ok: true, text: 'Key saved in this browser.' });
      if (provider.api === 'openai' && (await hasAddressPermission(target))) await check(key);
    } catch (e) {
      setStatus({ ok: false, text: message(e, 'Could not save the key.') });
    }
  }

  async function onRemoveKey() {
    await deleteAiKey(provider.id);
    setModels(null);
    setStatus({ ok: true, text: 'Key removed from this browser.' });
  }

  /** Saves the address, asks Chrome for access to it (from this click), then lists models. */
  async function onAllowAddress() {
    const checked = checkBaseUrl(urlDraft);
    if (!checked.ok) {
      setStatus({ ok: false, text: checked.error });
      return;
    }
    const c = { ...checked, url: withDefaultPath(provider, checked.url) };
    const granted = await requestAddressPermission(c.url);
    setAllowed(granted);
    await save({ aiUrls: { ...settings.aiUrls, [provider.id]: c.url } });
    setUrlDraft(c.url);
    if (!granted) {
      setStatus({ ok: false, text: `Chrome did not allow access to ${hostOf(c.url)}, so the assistant cannot reach it.` });
      return;
    }
    const key = provider.key === 'none' ? null : await getAiKey(provider.id);
    if (provider.key === 'required' && !key) {
      setStatus({ ok: true, text: `Address saved. Now add your ${provider.name} API key.` });
      return;
    }
    await check(key, { ...target, baseUrl: c.url });
  }

  function commitModel(value: string) {
    const v = value.trim();
    if (v === (settings.aiModels[provider.id] ?? '')) return;
    void save({ aiModels: { ...settings.aiModels, [provider.id]: v } });
  }

  const keyLabel = provider.id === 'anthropic' ? 'Anthropic API key' : `${provider.name} API key${provider.key === 'optional' ? ' (optional)' : ''}`;

  return (
    <Card className="p-5">
      <SectionTitle description="Optional and off by default. Everything else in konteyCodey works without AI, including the “Review without AI” checklist on each question.">
        AI assistant
      </SectionTitle>
      <div className="flex flex-col gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings.aiEnabled} onChange={(e) => void save({ aiEnabled: e.target.checked })} />
          Turn on the AI assistant (explain or review a solution, suggest an optimized version, write a weekly review)
        </label>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
          <li>Choose a free provider with your own free key, a free model running on your computer, or Claude. konteyCodey has no server: requests go straight from this browser to the provider you choose.</li>
          <li>Nothing is sent until you press Send, and you can preview the exact request first.</li>
          <li>Answers are labelled AI-generated with the provider and model that wrote them, kept apart from your own notes and solutions, and never synced to GitHub.</li>
        </ul>
        {settings.aiEnabled && (
          <>
            <Field label="Provider" htmlFor="s-ai-provider">
              <Select
                id="s-ai-provider"
                className="w-full md:w-96"
                value={settings.aiProvider}
                onChange={(e) => void save({ aiProvider: e.target.value as AiProviderId })}
              >
                {AI_PROVIDER_GROUPS.map((g) => (
                  <optgroup key={g.group} label={g.label}>
                    {AI_PROVIDER_IDS.filter((id) => AI_PROVIDERS[id].group === g.group).map((id) => (
                      <option key={id} value={id}>
                        {AI_PROVIDERS[id].name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>

            <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-xs" aria-label={`About ${provider.name}`}>
              <p className="text-text">{provider.cost}</p>
              {provider.setup && <p className="text-muted">{provider.setup}</p>}
              <p className="text-muted">
                Requests go from this browser to <span className="font-mono text-text">{hostOf(target.baseUrl) || '(no address yet)'}</span>.
                {provider.keyUrl && (
                  <>
                    {' '}
                    <a href={provider.keyUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      {provider.group === 'free' ? 'Get a free key ↗' : 'Create a key ↗'}
                    </a>
                  </>
                )}
              </p>
            </div>

            {provider.editableUrl && (
              <div className="flex flex-wrap items-end gap-2">
                <Field
                  label="API address"
                  htmlFor="s-ai-url"
                  className="w-full md:w-96"
                  hint={allowed === false ? 'Not allowed yet: press “Allow and check”, and Chrome will ask you.' : allowed ? 'Allowed.' : undefined}
                >
                  <Input
                    id="s-ai-url"
                    type="url"
                    inputMode="url"
                    spellCheck={false}
                    placeholder={provider.baseUrl || 'https://example.com/v1'}
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                  />
                </Field>
                <Button onClick={() => void onAllowAddress()} disabled={busy}>
                  Allow and check
                </Button>
              </div>
            )}

            {provider.key !== 'none' &&
              (savedKey === undefined ? null : savedKey ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    API key saved (ends in <span className="font-mono">{savedKey.slice(-4)}</span>)
                  </span>
                  <Button size="sm" onClick={() => void check(savedKey)} disabled={busy || (provider.editableUrl && allowed === false)}>
                    {busy ? 'Checking…' : provider.api === 'openai' ? 'Check key and load models' : 'Check key'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void onRemoveKey()}>
                    Remove key
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label={keyLabel} htmlFor="s-ai-key" className="w-full md:w-96" hint="Stored only in this browser's extension storage, never in backups, settings or GitHub.">
                    <Input id="s-ai-key" type="password" autoComplete="off" spellCheck={false} value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} />
                  </Field>
                  <Button variant="primary" disabled={!keyDraft.trim()} onClick={() => void onSaveKey()}>
                    Save key
                  </Button>
                </div>
              ))}

            {status && (
              <p role="status" className={status.ok ? 'text-xs text-success' : 'text-xs text-danger'}>
                {status.text}
              </p>
            )}

            {provider.api === 'anthropic' ? (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label="Model" htmlFor="s-ai-model">
                    <Select id="s-ai-model" value={settings.aiModel} onChange={(e) => void save({ aiModel: e.target.value as Settings['aiModel'] })}>
                      {AI_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Effort" htmlFor="s-ai-effort" hint="More effort means slower, more thorough and more expensive answers.">
                    <Select id="s-ai-effort" value={settings.aiEffort} onChange={(e) => void save({ aiEffort: e.target.value as Settings['aiEffort'] })}>
                      {AI_EFFORTS.map((x) => (
                        <option key={x} value={x}>
                          {AI_EFFORT_LABELS[x]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <p className="text-xs text-muted">
                  {fallback
                    ? 'Requests to this model opt into Anthropic’s server-side fallback: if a safety check declines a request, Anthropic retries it on its recommended fallback model, and the answer names the model that wrote it.'
                    : 'This model has no server-side fallback: if a safety check declines a request, you see that it was declined and nothing is saved.'}
                </p>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <Field
                  label="Model"
                  htmlFor="s-ai-model-id"
                  className="w-full md:w-96"
                  hint={
                    models
                      ? 'Pick from the list or type a model ID.'
                      : provider.key === 'none'
                        ? 'Type a model ID, or press Load models to list the models on your server.'
                        : 'Type a model ID, or check the key to load the list of models this provider offers you.'
                  }
                >
                  <Input
                    id="s-ai-model-id"
                    list="s-ai-model-list"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="Model ID"
                    value={modelDraft}
                    onChange={(e) => {
                      setModelDraft(e.target.value);
                      // Picking from the list fires a change with a full ID: save it straight away.
                      if (models?.some((m) => m.id === e.target.value)) commitModel(e.target.value);
                    }}
                    onBlur={(e) => commitModel(e.target.value)}
                  />
                </Field>
                <datalist id="s-ai-model-list">
                  {(shownModels ?? []).map((m) => (
                    <option key={m.id} value={m.id} />
                  ))}
                </datalist>
                {hasPricing && (
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />
                    List only free models
                  </label>
                )}
                {provider.key === 'none' && (
                  <div>
                    <Button size="sm" onClick={() => void check(null)} disabled={busy || allowed === false}>
                      {busy ? 'Checking…' : 'Load models'}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
