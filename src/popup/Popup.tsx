import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { formatDuration, formatLocalDateTime, isSameLocalDay } from '../core/format';
import { todayKey } from '../core/heatmap';
import { revisionQueue } from '../core/insights';
import type { TabMessage, TrackerStatus } from '../core/messages';
import { parseHideWords, SAMPLE_SCENARIO_LABELS, SAMPLE_SCENARIOS, type SampleScenario } from '../core/page-sample';
import { projectDocUrl } from '../core/project';
import type { SampleResult } from '../content/page-sample';
import { loadSettings } from '../core/settings';
import { goalFromSettings, hasGoal, studySummary, type StudySummary } from '../core/study';
import { languageName, STATUS_LABELS, type SubmissionStatus } from '../core/taxonomy';
import { clock } from '../core/tracker';
import { loadRecentActivity } from '../db/activity';
import { db } from '../db/database';
import { questionForKey } from '../db/lookup';
import { pageKeyFor } from '../platforms/page-key';
import { detectFromUrl, PLATFORM_NAMES, type Detection } from '../platforms/registry';
import { Badge, Button, Logo } from '../ui/components';
import { requestSync } from '../ui/sync';
import { GoalMeter } from '../ui/study';
import { useGithub } from '../ui/useGithub';

interface ActiveTab {
  id: number | null;
  url: string | null;
  title: string | null;
}

/**
 * Reads the active tab. Because the extension has host permissions only for
 * supported platforms (and no `tabs` permission), Chrome reveals the URL and
 * title only on those sites; everywhere else both are undefined.
 */
async function readActiveTab(): Promise<ActiveTab> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return { id: tab?.id ?? null, url: tab?.url ?? null, title: tab?.title ?? null };
}

function openDashboard(hash: string) {
  void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') + hash });
  window.close();
}

/** Talks to the content script in the tab; null when it is not there (e.g. the page was open before install). */
async function toTab<T>(tabId: number | null, msg: TabMessage): Promise<T | null> {
  if (tabId === null) return null;
  try {
    return ((await browser.tabs.sendMessage(tabId, msg)) as T | undefined) ?? null;
  } catch {
    return null;
  }
}

const PAUSE_TEXT: Record<string, string> = {
  hidden: 'paused — tab hidden',
  unfocused: 'paused — window not focused',
  inactive: 'paused — no recent input',
  stopped: 'stopped',
};

export function Popup() {
  const [tab, setTab] = useState<ActiveTab | null>(null);
  const [tracker, setTracker] = useState<TrackerStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const gh = useGithub();

  useEffect(() => {
    void readActiveTab().then(setTab, () => setTab({ id: null, url: null, title: null }));
  }, []);

  useEffect(() => {
    if (!tab?.id) return;
    let alive = true;
    const poll = () => void toTab<TrackerStatus>(tab.id, { type: 'tracker.get' }).then((s) => alive && setTracker(s));
    poll();
    const t = setInterval(poll, 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [tab?.id]);

  const detection: Detection | null = tab ? detectFromUrl(tab.url) : null;
  const supported = detection && detection.platformId !== 'other' ? detection : null;

  const existing = useLiveQuery(async () => {
    if (!supported) return null;
    return (await questionForKey(pageKeyFor(supported))) ?? null;
  }, [supported?.canonicalUrl, supported?.platformQuestionId]);

  const today = useLiveQuery(async () => {
    const now = new Date();
    const t = todayKey();
    const [{ input, allReviews }, settings] = await Promise.all([loadRecentActivity(t, STREAK_WINDOW_DAYS), loadSettings()]);
    return {
      saved: input.questions.filter((q) => isSameLocalDay(q.createdAt, now)).length,
      solved: input.questions.filter((q) => q.status === 'accepted' && isSameLocalDay(q.solvedAt, now)).length,
      due: revisionQueue(input.questions, allReviews, t, settings.revisionIntervals).filter((p) => p.due <= t).length,
      // Tracker estimate for sessions that started today (local time).
      // null when the tracker recorded nothing today: unknown, not zero (questions may have been added by hand).
      activeSeconds: (() => {
        const todays = input.sessions.filter((s) => isSameLocalDay(s.startedAt, now));
        return todays.length ? todays.reduce((n, s) => n + s.activeSeconds, 0) : null;
      })(),
      study: studySummary(input, goalFromSettings(settings), t, STREAK_WINDOW_DAYS),
    };
  }, []);

  async function capture() {
    // Preferred: the page script reads the editor (read-only) and the background opens the form.
    const res = await toTab<{ draftId: string | null }>(tab?.id ?? null, { type: 'capture.request' });
    if (res?.draftId) return window.close();
    const params = new URLSearchParams();
    if (tab?.url) params.set('url', tab.url);
    if (tab?.title) params.set('title', tab.title);
    openDashboard(`#/capture?${params.toString()}`);
  }

  async function startStop() {
    const next = await toTab<TrackerStatus>(tab?.id ?? null, { type: tracker?.tracking ? 'tracker.stop' : 'tracker.start' });
    if (next) setTracker(next);
    else setMessage('Reload the page so konteyCodey can track it.');
  }

  async function syncNow() {
    setMessage('Syncing…');
    const r = (await requestSync('manual')) as { state?: string; error?: string; report?: { commits: unknown[] } } | null;
    setMessage(
      r?.state === 'done'
        ? r.report?.commits.length
          ? `Synced: ${r.report.commits.length} commit${r.report.commits.length === 1 ? '' : 's'}.`
          : 'Already up to date.'
        : (r?.error ?? 'Sync did not run.'),
    );
  }

  return (
    <div className="relative flex w-[360px] flex-col gap-3 overflow-hidden p-4 text-sm">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 h-48 w-48 rounded-full bg-sunset opacity-20 blur-3xl" />
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Logo size={32} />
          <div>
            <div className="font-display text-[1.75rem] font-bold leading-none tracking-wide">
              kontey<span className="text-accent">Codey</span>
            </div>
            <div className="mt-0.5 text-[11px] text-subtle">Solve. Track. Learn. Prove.</div>
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={() => openDashboard('#/overview')}>
          Dashboard ↗
        </Button>
      </header>

      <section className="relative rounded-2xl border border-border bg-surface p-3.5 shadow-card" aria-label="Current page">
        {tab === null ? (
          <p className="text-muted">Checking this tab…</p>
        ) : supported ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">Current platform</span>
              <Badge tone="accent">{PLATFORM_NAMES[supported.platformId]}</Badge>
            </div>
            {supported.isQuestionPage ? (
              <div className="flex flex-col gap-1 text-xs text-muted">
                <div>
                  Question:{' '}
                  {tracker?.page?.title ? (
                    <span className="text-text">{tracker.page.title}</span>
                  ) : (
                    <span className="font-mono text-text">{supported.platformQuestionId}</span>
                  )}
                  {tracker?.page?.difficulty && <span> · {tracker.page.difficulty}</span>}
                </div>
                <div>
                  Result:{' '}
                  {tracker?.judging ? (
                    <span className="text-text">judging…</span>
                  ) : tracker?.result ? (
                    <span className="text-text">
                      {tracker.result.status === 'accepted' ? '✓ ' : '✕ '}
                      {STATUS_LABELS[tracker.result.status as SubmissionStatus] ?? tracker.result.verdict}
                      {tracker.result.runtimeMs !== null && ` · ${tracker.result.runtimeMs} ms`}
                    </span>
                  ) : (
                    <span>{tracker?.detectionNote ?? 'none detected yet'}</span>
                  )}
                </div>
                {tracker?.result?.language && (
                  <div>
                    Language: <span className="text-text">{languageName(tracker.result.language)}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-muted">
                {supported.platformId === 'nextwave'
                  ? 'konteyCodey does not yet recognise NextWave question pages automatically. Start the timer yourself when you work on a question.'
                  : 'This page is not a question page.'}
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5" aria-live="polite">
              <div>
                <div className="font-pixel text-2xl font-semibold leading-tight tabular-nums">{tracker ? clock(tracker.activeSeconds) : '—:—'}</div>
                <div className="text-[11px] text-muted">
                  {!tracker
                    ? 'Timer not available on this tab — reload the page.'
                    : tracker.blockedReason
                      ? tracker.blockedReason
                      : tracker.tracking
                        ? tracker.isActive
                          ? `active · ${tracker.trigger === 'manual' ? 'started by you' : 'automatic'}`
                          : (PAUSE_TEXT[tracker.pausedReason ?? ''] ?? 'paused')
                        : 'not tracking'}
                </div>
              </div>
              {tracker && !tracker.blockedReason?.toLowerCase().includes('assessment') && (
                <Button size="sm" onClick={startStop}>
                  {tracker.tracking ? 'Stop' : 'Start timer'}
                </Button>
              )}
            </div>

            {existing ? (
              <Button variant="secondary" onClick={() => openDashboard(`#/q/${existing.id}`)}>
                Already saved · Open “{existing.title.length > 28 ? existing.title.slice(0, 27) + '…' : existing.title}”
              </Button>
            ) : (
              <Button variant="primary" onClick={capture}>
                Save this question
              </Button>
            )}

            <SampleSaver tabId={tab.id} platformName={PLATFORM_NAMES[supported.platformId]} open={supported.platformId === 'nextwave'} />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted">This site is not a supported platform, so konteyCodey cannot see it. You can still add any question by hand.</p>
            <Button variant="primary" onClick={() => openDashboard('#/capture')}>
              Add a question manually
            </Button>
          </div>
        )}
      </section>

      <section className="grid grid-cols-4 gap-2" aria-label="Today">
        <Mini label="Saved today" value={today?.saved} />
        <Mini label="Solved today" value={today?.solved} />
        <Mini label="Coding today" value={today ? (today.activeSeconds === null ? '—' : formatDuration(today.activeSeconds)) : undefined} title="Active time the tracker estimated today; — when it recorded nothing" />
        <Mini label="Due to revise" value={today?.due} onClick={() => openDashboard('#/analytics')} />
      </section>

      {today && <GoalStrip study={today.study} />}

      <section className="relative flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface text-xs shadow-card">
        <Row
          label="GitHub"
          value={
            !gh ? (
              '…'
            ) : !gh.config ? (
              <button type="button" className="text-accent hover:underline" onClick={() => openDashboard('#/github')}>
                Connect
              </button>
            ) : gh.status.needsReconnect ? (
              <span className="text-danger">Reconnect needed</span>
            ) : (
              <span>
                {gh.pending ? `${gh.pending} waiting` : 'Up to date'}
                {gh.status.lastSuccessAt && <span className="text-subtle"> · {formatLocalDateTime(gh.status.lastSuccessAt)}</span>}
              </span>
            )
          }
        />
        {gh?.config && !gh.status.needsReconnect && (
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="truncate text-muted">
              {gh.config.owner}/{gh.config.repo}
            </span>
            <Button size="sm" variant="ghost" onClick={syncNow}>
              Sync now
            </Button>
          </div>
        )}
      </section>
      {message && (
        <p role="status" className="text-xs text-muted">
          {message}
        </p>
      )}
    </div>
  );
}

/**
 * Saves a cleaned copy of the page (src/core/page-sample.ts) to the user's
 * computer, so they can share real page structure with whoever builds
 * support for the site. Nothing is uploaded.
 */
function SampleSaver({ tabId, platformName, open }: { tabId: number | null; platformName: string; open: boolean }) {
  const [scenario, setScenario] = useState<SampleScenario>('question_before_submit');
  const [hide, setHide] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

  async function save() {
    setBusy(true);
    setNote(null);
    const r = await toTab<SampleResult>(tabId, { type: 'sample.build', scenario, hideWords: parseHideWords(hide) });
    setBusy(false);
    if (!r) return setNote({ text: 'Reload the page, then try again.', ok: false });
    if (!r.ok) return setNote({ text: r.error, ok: false });
    const url = URL.createObjectURL(new Blob([r.html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = r.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setNote({ text: `Saved ${r.fileName} (${Math.max(1, Math.round(r.stats.bytes / 1024))} KB) to your Downloads. Open it and search for your name before you share it.`, ok: true });
  }

  return (
    <details open={open} className="rounded-xl border border-border px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium text-text">Help add {platformName} support: save a page sample</summary>
      <div className="mt-2 flex flex-col gap-2 text-muted">
        <p>
          Saves a cleaned copy of this page to your computer. Scripts, images, form values, e-mails, phone numbers and tokens are removed. Nothing is
          sent anywhere.{' '}
          <a className="text-accent hover:underline" href={projectDocUrl('docs/page-samples.md')} target="_blank" rel="noreferrer">
            How to share it
          </a>
        </p>
        <label className="flex flex-col gap-1">
          <span>What is on screen?</span>
          <select
            className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-text"
            value={scenario}
            onChange={(e) => setScenario(e.target.value as SampleScenario)}
          >
            {SAMPLE_SCENARIOS.map((s) => (
              <option key={s} value={s}>
                {SAMPLE_SCENARIO_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span>Words to hide (your name, roll number), separated by commas</span>
          <input
            className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-text"
            value={hide}
            onChange={(e) => setHide(e.target.value)}
            placeholder="e.g. Your Name, 21XX1A0501"
            autoComplete="off"
          />
        </label>
        <Button size="sm" onClick={save} disabled={busy || tabId === null}>
          {busy ? 'Cleaning…' : 'Save cleaned sample'}
        </Button>
        {note && (
          <p role="status" className={note.ok ? 'text-text' : 'text-danger'}>
            {note.text}
          </p>
        )}
      </div>
    </details>
  );
}

/** The popup reads this many days of records; longer streaks show as "N+". */
const STREAK_WINDOW_DAYS = 120;

function GoalStrip({ study }: { study: StudySummary }) {
  const { goal, today } = study;
  const streak = `${study.streak.current}${study.capped.streak ? '+' : ''} day${study.streak.current === 1 ? '' : 's'}`;
  return (
    <section className="relative flex flex-col gap-2 rounded-2xl border border-border bg-surface px-3 py-2.5 text-xs shadow-card" aria-label="Daily goal">
      {hasGoal(goal) ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{today.met ? 'Daily goal met' : 'Daily goal'}</span>
            <span className="text-muted">
              Met {study.metThisWeek} of the last 7 days
            </span>
          </div>
          {goal.questions !== null && <GoalMeter label="Questions" value={today.practised} target={goal.questions} />}
          {goal.minutes !== null && <GoalMeter label="Active minutes" value={today.activeMinutes} target={goal.minutes} />}
        </>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">No daily goal set.</span>
          <button type="button" className="text-accent hover:underline" onClick={() => openDashboard('#/settings')}>
            Set a goal
          </button>
        </div>
      )}
      <div className="text-muted" title="Days in a row with any recorded practice">
        Practice streak: <span className="font-medium text-text tabular-nums">{streak}</span>
      </div>
    </section>
  );
}

function Mini({ label, value, onClick, title }: { label: string; value: number | string | undefined; onClick?: () => void; title?: string }) {
  const body = (
    <>
      <div className="text-[11px] text-muted" title={title}>
        {label}
      </div>
      <div className="mt-0.5 truncate font-pixel text-lg font-semibold leading-tight tabular-nums">{value ?? '—'}</div>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="relative rounded-2xl border border-border bg-surface px-2.5 py-2 text-left shadow-card transition-colors hover:border-border-strong">
      {body}
    </button>
  ) : (
    <div className="relative rounded-2xl border border-border bg-surface px-2.5 py-2 shadow-card">{body}</div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <span className="text-muted">{label}</span>
      <span className="text-right text-subtle">{value}</span>
    </div>
  );
}
