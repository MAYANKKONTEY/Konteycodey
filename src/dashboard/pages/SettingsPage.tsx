import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { libraryToMarkdown, questionsToCsv } from '../../core/export';
import { AI_EFFORTS, AI_EFFORT_LABELS, AI_MODELS, aiModel } from '../../core/ai';
import { ANALYTICS_CADENCES, DEFAULT_REVISION_INTERVALS, type Settings } from '../../core/settings';
import { checkAiKey, deleteAiKey, getAiKey, saveAiKey } from '../../ai/client';
import { DIFFICULTY_LABELS, LANGUAGES, NORMALIZED_DIFFICULTIES, SUBJECTS } from '../../core/taxonomy';
import { deleteEverything, exportBackup, importBackup, type ImportResult } from '../../db/backup';
import { db } from '../../db/database';
import { Button, Card, Field, Input, SectionTitle, Select } from '../../ui/components';
import { downloadJson, downloadText, timestampForFilename } from '../../ui/download';
import { href } from '../../ui/router';
import { getThemePreference, setThemePreference, type ThemePreference } from '../../ui/theme';
import { GoalFields, ReminderFields } from '../../ui/study';
import { useSettings } from '../../ui/useSettings';

const CADENCE_LABELS: Record<Settings['analyticsCadence'], string> = {
  every_sync: 'With every sync',
  '6h': 'At most every 6 hours',
  daily: 'At most once a day',
  manual: 'Only when I press Sync now',
};

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export function SettingsPage() {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference);
  const [settings, save] = useSettings();
  const counts = useLiveQuery(async () => ({ questions: await db.questions.count(), solutions: await db.solutions.count() }), []);
  const [usage, setUsage] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [deleted, setDeleted] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setUsage(e.usage != null ? formatBytes(e.usage) : null));
  }, [counts?.questions, counts?.solutions]);

  async function onExport() {
    downloadJson(`konteycodey-backup-${timestampForFilename()}.json`, await exportBackup());
    void save({ lastBackupAt: new Date().toISOString() });
  }

  async function onExportCsv() {
    const [qs, attempts] = await Promise.all([db.questions.toArray(), db.attempts.toArray()]);
    downloadText(`konteycodey-questions-${timestampForFilename()}.csv`, questionsToCsv(qs, attempts), 'text/csv;charset=utf-8');
  }

  async function onExportMarkdown() {
    const [qs, solutions] = await Promise.all([db.questions.toArray(), db.solutions.toArray()]);
    downloadText(`konteycodey-questions-${timestampForFilename()}.md`, libraryToMarkdown(qs, solutions), 'text/markdown;charset=utf-8');
  }

  async function onImport(file: File) {
    try {
      const json: unknown = JSON.parse(await file.text());
      setImportResult(await importBackup(json));
    } catch {
      setImportResult({ ok: false, error: 'This file is not valid JSON.' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function onDeleteAll() {
    await deleteEverything();
    setConfirmText('');
    setDeleted(true);
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">Tracking, sync, appearance, privacy and your data.</p>
      </header>

      {settings && (
        <Card className="p-5">
          <SectionTitle description="Time counts only while a recognised question page is visible, focused and you interacted recently. Assessment and exam pages are never tracked.">
            Time tracking
          </SectionTitle>
          <div className="flex flex-col gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.trackingEnabled} onChange={(e) => void save({ trackingEnabled: e.target.checked })} />
              Track time automatically on question pages
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.showPagePill} onChange={(e) => void save({ showPagePill: e.target.checked })} />
              Notifications: show the “Question detected” card and timer on question pages
            </label>
            <Field label="Pause after no input for (minutes)" htmlFor="s-idle" className="max-w-xs" hint="Between 0.5 and 30. Default 2.">
              <Input
                id="s-idle"
                type="number"
                min={0.5}
                max={30}
                step={0.5}
                value={settings.inactivityMinutes}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 0.5 && v <= 30) void save({ inactivityMinutes: v });
                }}
              />
            </Field>
          </div>
        </Card>
      )}

      {settings && (
        <Card className="p-5">
          <SectionTitle description="Set a target for each day. Progress shows in the toolbar popup and on the Overview, counted from what you record.">
            Daily goal and reminders
          </SectionTitle>
          <div className="flex flex-col gap-5">
            <GoalFields settings={settings} save={save} />
            <ReminderFields settings={settings} save={save} />
          </div>
        </Card>
      )}

      {settings && (
        <Card className="p-5">
          <SectionTitle description="konteyCodey never submits code, types in the editor or clicks anything on the page. Results come only from the platform's public data.">
            Capture
          </SectionTitle>
          <div className="flex flex-col gap-4 text-sm">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-medium">Capture mode</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="capture-mode" className="mt-1" checked={settings.captureMode === 'manual'} onChange={() => void save({ captureMode: 'manual' })} />
                <span>
                  Manual — the card on the page offers Review and Save; nothing is saved until you click.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="capture-mode" className="mt-1" checked={settings.captureMode === 'automatic'} onChange={() => void save({ captureMode: 'automatic' })} />
                <span>
                  Automatic — when konteyCodey verifies an Accepted result on the platform, the question is saved with the code in the editor at that moment.
                  Works on Codeforces and LeetCode with your handle set on the <a href={href('/import')} className="text-accent hover:underline">Import page</a>.
                </span>
              </label>
            </fieldset>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.detectSubmissions} onChange={(e) => void save({ detectSubmissions: e.target.checked })} />
              Detect submission results while I am on a question page (Codeforces: every verdict; LeetCode: accepted only)
            </label>
          </div>
        </Card>
      )}

      {settings && (
        <Card className="p-5">
          <SectionTitle description="Pre-filled on new questions; you can always change them.">Defaults</SectionTitle>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Default language" htmlFor="s-lang">
              <Select id="s-lang" value={settings.defaultLanguage ?? ''} onChange={(e) => void save({ defaultLanguage: e.target.value || null })}>
                <option value="">None</option>
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Default subject" htmlFor="s-subject">
              <Select id="s-subject" value={settings.defaultSubject ?? ''} onChange={(e) => void save({ defaultSubject: e.target.value || null })}>
                <option value="">None</option>
                {SUBJECTS.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Default difficulty" htmlFor="s-difficulty" hint="Used only when the platform gives no difficulty.">
              <Select
                id="s-difficulty"
                value={settings.defaultDifficulty ?? ''}
                onChange={(e) => void save({ defaultDifficulty: (e.target.value || null) as Settings['defaultDifficulty'] })}
              >
                <option value="">None (unknown)</option>
                {NORMALIZED_DIFFICULTIES.filter((d) => d !== 'unknown').map((d) => (
                  <option key={d} value={d}>{DIFFICULTY_LABELS[d]}</option>
                ))}
              </Select>
            </Field>
            <IntervalsField value={settings.revisionIntervals} onSave={(revisionIntervals) => void save({ revisionIntervals })} />
          </div>
        </Card>
      )}

      {settings && (
        <Card className="p-5">
          <SectionTitle description={<>Repository, token and what to publish are on the <a href={href('/github')} className="text-accent hover:underline">GitHub page</a>.</>}>
            GitHub sync
          </SectionTitle>
          <div className="flex flex-col gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.autoSync} onChange={(e) => void save({ autoSync: e.target.checked })} />
              Sync automatically (about 30 seconds after a change, and every 15 minutes)
            </label>
            <Field
              label="Update analytics files and portfolio README"
              htmlFor="s-cadence"
              className="max-w-sm"
              hint="Analytics commits are made only when the numbers actually changed."
            >
              <Select id="s-cadence" value={settings.analyticsCadence} onChange={(e) => void save({ analyticsCadence: e.target.value as Settings['analyticsCadence'] })}>
                {ANALYTICS_CADENCES.map((c) => (
                  <option key={c} value={c}>{CADENCE_LABELS[c]}</option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>
      )}

      {settings && <AiSettings settings={settings} save={save} />}

      <Card className="p-5">
        <SectionTitle>Appearance</SectionTitle>
        <Field label="Theme" htmlFor="s-theme" className="max-w-xs">
          <Select
            id="s-theme"
            value={theme}
            onChange={(e) => {
              const v = e.target.value as ThemePreference;
              setTheme(v);
              setThemePreference(v);
            }}
          >
            <option value="system">Match system</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </Select>
        </Field>
      </Card>

      <Card className="p-5">
        <SectionTitle description="Your library lives in this browser's IndexedDB. Uninstalling the extension deletes it, so keep a backup until GitHub sync is set up.">
          Your data
        </SectionTitle>
        <p className="mb-4 text-sm text-muted">
          {counts ? `${counts.questions} questions · ${counts.solutions} solutions` : '…'}
          {usage && ` · about ${usage} used by this extension`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onExport}>
            Export backup (JSON)
          </Button>
          <Button onClick={onExportCsv}>Export CSV</Button>
          <Button onClick={onExportMarkdown}>Export Markdown</Button>
          <Button onClick={() => fileRef.current?.click()}>Import backup…</Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Backup file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
            }}
          />
        </div>
        {importResult && (
          <div
            role="status"
            className={
              'mt-4 rounded-md border px-3 py-2 text-sm ' +
              (importResult.ok ? 'border-success/40 bg-success/10' : 'border-danger/40 bg-danger/10 text-danger')
            }
          >
            {importResult.ok ? (
              <>
                Imported {importResult.report.added} question{importResult.report.added === 1 ? '' : 's'}.
                {importResult.report.skippedExisting > 0 && ` ${importResult.report.skippedExisting} already existed and were left unchanged.`}
                {importResult.report.skippedDuplicates.length > 0 &&
                  ` ${importResult.report.skippedDuplicates.length} matched a different question in your library and were skipped.`}
              </>
            ) : (
              importResult.error
            )}
          </div>
        )}
        <p className="mt-3 text-xs text-subtle">
          Imports only add questions. Nothing already in your library is overwritten.
        </p>
      </Card>

      <Card className="p-5">
        <SectionTitle description="What konteyCodey reads and stores.">Privacy</SectionTitle>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>The extension can only see pages on NextWave, LeetCode, HackerRank, CodeChef and Codeforces. Other sites are invisible to it.</li>
          <li>
            konteyCodey has no servers and no telemetry. Network requests go only to the platforms' public question APIs (for details you ask it to
            fill in or import), once you connect it, to GitHub — and only to your chosen repository — and, only if you turn on the AI assistant and press Send, to api.anthropic.com.
          </li>
          <li>Passwords, cookies and account details are never read. Code is read from the page's editor only when you press Save, and nothing is ever typed or submitted for you.</li>
          <li>Time tracking stops on pages that look like exams or assessments.</li>
          <li>
            The AI assistant is off unless you turn it on. When on, a request is sent to Anthropic only when you press Send, after a preview of
            exactly what is included. Answers are stored here and labelled AI-generated; they are never synced to GitHub.
          </li>
        </ul>
      </Card>

      <Card className="border-danger/40 p-5">
        <SectionTitle description="Permanently removes every question, solution and note from this browser, the GitHub connection, the AI key and your settings (handles, goal, reminders).">Delete local data</SectionTitle>
        {deleted ? (
          <p className="text-sm text-muted">All local data was deleted.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <Field label='Type "DELETE" to confirm' htmlFor="s-confirm" className="w-56">
              <Input id="s-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </Field>
            <Button variant="danger" disabled={confirmText !== 'DELETE'} onClick={onDeleteAll}>
              Delete everything
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Revision intervals as a comma-separated list of days; saved only when valid. */
function IntervalsField({ value, onSave }: { value: readonly number[]; onSave: (v: number[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(value.join(', ')), [value]);
  function commit() {
    const parts = text.split(/[,\s]+/).filter(Boolean).map(Number);
    const ok = parts.length >= 1 && parts.length <= 12 && parts.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 3650 && (i === 0 || n > parts[i - 1]!));
    if (!ok) return setError('Whole days, increasing, 1–12 values (e.g. 1, 3, 7, 14).');
    setError(null);
    onSave(parts);
  }
  return (
    <Field
      label="Revision intervals (days)"
      htmlFor="s-intervals"
      error={error ?? undefined}
      hint={`Days until the next review after each successful one. Default ${DEFAULT_REVISION_INTERVALS.join(', ')}.`}
    >
      <Input id="s-intervals" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} aria-invalid={error ? true : undefined} />
    </Field>
  );
}

/** Optional AI assistant: the user's own Anthropic key, model and effort. */
function AiSettings({ settings, save }: { settings: Settings; save: (patch: Partial<Settings>) => Promise<void> }) {
  const savedKey = useLiveQuery(() => getAiKey(), [], undefined);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const fallback = aiModel(settings.aiModel)?.serverFallback ?? false;

  async function onSaveKey() {
    setStatus(null);
    try {
      await saveAiKey(draft);
      setDraft('');
      setStatus({ ok: true, text: 'Key saved in this browser.' });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not save the key.' });
    }
  }

  async function onCheck() {
    const key = await getAiKey();
    if (!key) return;
    setChecking(true);
    setStatus(null);
    try {
      await checkAiKey({ apiKey: key });
      setStatus({ ok: true, text: 'Anthropic accepted the key.' });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'The check failed.' });
    } finally {
      setChecking(false);
    }
  }

  async function onRemove() {
    await deleteAiKey();
    setStatus({ ok: true, text: 'Key removed from this browser.' });
  }

  return (
    <Card className="p-5">
      <SectionTitle description="Optional and off by default. Everything else in konteyCodey works without it.">AI assistant</SectionTitle>
      <div className="flex flex-col gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings.aiEnabled} onChange={(e) => void save({ aiEnabled: e.target.checked })} />
          Turn on the AI assistant (explain or review a solution, suggest an optimized version, write a weekly review)
        </label>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
          <li>
            Uses your own Anthropic API key. Requests go straight from this browser to api.anthropic.com and are billed to your Anthropic account;
            konteyCodey has no server.
          </li>
          <li>Nothing is sent until you press Send, and you can preview the exact request first.</li>
          <li>Answers are labelled AI-generated, kept apart from your own notes and solutions, and never synced to GitHub.</li>
        </ul>
        {settings.aiEnabled && (
          <>
            {savedKey === undefined ? null : savedKey ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  API key saved (ends in <span className="font-mono">{savedKey.slice(-4)}</span>)
                </span>
                <Button size="sm" onClick={() => void onCheck()} disabled={checking}>
                  {checking ? 'Checking…' : 'Check key'}
                </Button>
                <Button size="sm" variant="danger" onClick={() => void onRemove()}>
                  Remove key
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <Field
                  label="Anthropic API key"
                  htmlFor="s-ai-key"
                  className="w-80"
                  hint="Create one in the Anthropic Console under API keys. Stored only in this browser's extension storage, never in backups or GitHub."
                >
                  <Input id="s-ai-key" type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
                </Field>
                <Button variant="primary" disabled={!draft.trim()} onClick={() => void onSaveKey()}>
                  Save key
                </Button>
              </div>
            )}
            {status && (
              <p role="status" className={status.ok ? 'text-xs text-success' : 'text-xs text-danger'}>
                {status.text}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Model" htmlFor="s-ai-model">
                <Select id="s-ai-model" value={settings.aiModel} onChange={(e) => void save({ aiModel: e.target.value as Settings['aiModel'] })}>
                  {AI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Effort" htmlFor="s-ai-effort" hint="More effort means slower, more thorough and more expensive answers.">
                <Select id="s-ai-effort" value={settings.aiEffort} onChange={(e) => void save({ aiEffort: e.target.value as Settings['aiEffort'] })}>
                  {AI_EFFORTS.map((x) => (
                    <option key={x} value={x}>{AI_EFFORT_LABELS[x]}</option>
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
        )}
      </div>
    </Card>
  );
}
