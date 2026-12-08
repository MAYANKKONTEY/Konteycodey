import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { deleteAllData, exportBackup, importBackup, type ImportResult } from '../../db/backup';
import { db } from '../../db/database';
import { Button, Card, Field, Input, SectionTitle, Select } from '../../ui/components';
import { downloadJson, timestampForFilename } from '../../ui/download';
import { getThemePreference, setThemePreference, type ThemePreference } from '../../ui/theme';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export function SettingsPage() {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference);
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
    await deleteAllData();
    setConfirmText('');
    setDeleted(true);
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">Appearance, privacy and your data.</p>
      </header>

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
          <li>Nothing is sent anywhere. There are no analytics and no servers; GitHub sync will only send what you choose to your own repository.</li>
          <li>Passwords, cookies and account details are never read.</li>
        </ul>
      </Card>

      <Card className="border-danger/40 p-5">
        <SectionTitle description="Permanently removes every question, solution and note from this browser.">Delete local data</SectionTitle>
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
