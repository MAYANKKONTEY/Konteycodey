import { useEffect, useState } from 'react';
import { saveSettings } from '../../core/settings';
import type { ImportSummary } from '../../import/common';
import { importCodeforces } from '../../import/codeforces';
import { importLeetCode } from '../../import/leetcode';
import { PlatformApiError, type FetchLike } from '../../platforms/api/http';
import { Button, Card, Field, Input, SectionTitle } from '../../ui/components';
import { href } from '../../ui/router';
import { requestSync } from '../../ui/sync';
import { useSettings } from '../../ui/useSettings';

const fetchImpl: FetchLike = (i, init) => fetch(i, init);

type State = { running: boolean; result: ImportSummary | null; note: string | null; error: string | null };
const idle: State = { running: false, result: null, note: null, error: null };

function describe(e: unknown, platform: string): string {
  if (e instanceof PlatformApiError && (e.status === 400 || e.status === 404)) return `${platform} did not recognise that name.`;
  if (e instanceof PlatformApiError && e.status === 429) return `${platform} is rate-limiting requests. Try again in a few minutes.`;
  return e instanceof Error ? e.message : String(e);
}

export function ImportPage() {
  const [settings] = useSettings();
  const [leet, setLeet] = useState('');
  const [cf, setCf] = useState('');
  const [leetState, setLeetState] = useState<State>(idle);
  const [cfState, setCfState] = useState<State>(idle);

  useEffect(() => {
    if (!settings) return;
    setLeet((v) => v || settings.leetcodeUsername || '');
    setCf((v) => v || settings.codeforcesHandle || '');
  }, [settings]);

  async function runLeet() {
    setLeetState({ ...idle, running: true });
    try {
      await saveSettings({ leetcodeUsername: leet.trim() });
      const result = await importLeetCode(leet.trim(), fetchImpl);
      setLeetState({ ...idle, result });
      if (result.questionsAdded || result.questionsUpdated) void requestSync('change');
    } catch (e) {
      setLeetState({ ...idle, error: describe(e, 'LeetCode') });
    }
  }

  async function runCf() {
    setCfState({ ...idle, running: true });
    try {
      await saveSettings({ codeforcesHandle: cf.trim() });
      const { groups, submissions, summary } = await importCodeforces(cf.trim(), fetchImpl);
      setCfState({ ...idle, result: summary, note: `${submissions} submissions on ${groups} problems found.` });
      if (summary.questionsAdded || summary.questionsUpdated || summary.attemptsAdded) void requestSync('change');
    } catch (e) {
      setCfState({ ...idle, error: describe(e, 'Codeforces') });
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Import history</h1>
        <p className="mt-1 text-sm text-muted">
          Pull your past work from the platforms' public APIs. Imports are safe to repeat: questions and submissions already in your library are
          recognised and skipped. Imported history is marked as imported, so it never inflates “saved today” or your streak on the day you import.
        </p>
      </header>

      <Card className="p-5">
        <SectionTitle description="Uses Codeforces' official public API (user.status). No sign-in needed.">Codeforces</SectionTitle>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Handle" htmlFor="imp-cf" className="w-64">
            <Input id="imp-cf" value={cf} onChange={(e) => setCf(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <Button variant="primary" disabled={!cf.trim() || cfState.running} onClick={runCf}>
            {cfState.running ? 'Importing…' : 'Import all submissions'}
          </Button>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
          <li>Every submission becomes an attempt with its exact verdict; a problem is “Accepted” once any submission was accepted.</li>
          <li>Problem ratings are kept as the platform shows them (“Custom” difficulty) and tags become topics.</li>
          <li>Code is not available from the API, so no solutions are imported. Add your code from the question page.</li>
        </ul>
        <Result state={cfState} />
      </Card>

      <Card className="p-5">
        <SectionTitle description="Uses LeetCode's public profile data. No sign-in, no cookies.">LeetCode</SectionTitle>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Username" htmlFor="imp-lc" className="w-64">
            <Input id="imp-lc" value={leet} onChange={(e) => setLeet(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <Button variant="primary" disabled={!leet.trim() || leetState.running} onClick={runLeet}>
            {leetState.running ? 'Importing…' : 'Import recent accepted'}
          </Button>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
          <li>LeetCode only shows the <strong className="text-text">20 most recent accepted</strong> submissions publicly. Run this regularly to keep up.</li>
          <li>Failed submissions, code and attempt counts are not public, so they stay unknown — they are never guessed.</li>
          <li>Question details (difficulty, topics) come from LeetCode's public question data.</li>
        </ul>
        <Result state={leetState} />
      </Card>

      <Card className="p-5">
        <SectionTitle>Other platforms</SectionTitle>
        <p className="text-sm text-muted">
          HackerRank, CodeChef and NextWave do not offer a public history API that konteyCodey can use without your login, so their questions are
          captured as you solve them (the in-page Save button or the toolbar icon), or added <a href={href('/capture')} className="text-accent hover:underline">by hand</a>.
          A JSON backup from another browser can be restored in <a href={href('/settings')} className="text-accent hover:underline">Settings</a>.
        </p>
      </Card>
    </div>
  );
}

function Result({ state }: { state: State }) {
  if (state.error)
    return (
      <p role="alert" className="mt-3 text-sm text-danger">
        {state.error}
      </p>
    );
  if (!state.result) return null;
  const r = state.result;
  return (
    <div role="status" className="mt-3 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm">
      {state.note && <div>{state.note}</div>}
      <div>
        {r.questionsAdded} question{r.questionsAdded === 1 ? '' : 's'} added, {r.questionsUpdated} updated, {r.attemptsAdded} attempt
        {r.attemptsAdded === 1 ? '' : 's'} recorded, {r.skipped} already up to date.
      </div>
      {r.errors.length > 0 && (
        <details className="mt-1 text-danger">
          <summary className="cursor-pointer">{r.errors.length} could not be imported</summary>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {r.errors.slice(0, 20).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
