/**
 * Daily goal and revision-reminder controls, shared by Settings and the
 * first-run setup.
 */
import { useEffect, useState } from 'react';
import { parseDayKey } from '../core/analytics';
import type { Settings } from '../core/settings';
import { describeGoal, formatHour, GOAL_MINUTE_RANGE, GOAL_QUESTION_RANGE, hasGoal, REMINDER_HOURS, type StudySummary } from '../core/study';
import { Button, Card, Field, Input, SectionTitle, Select } from './components';

type Save = (patch: Partial<Settings>) => Promise<void>;

function GoalInput({
  id,
  label,
  hint,
  value,
  range,
  onSave,
}: {
  id: string;
  label: string;
  hint: string;
  value: number | null;
  range: { min: number; max: number };
  onSave: (v: number | null) => void;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  const rangeError = `A whole number from ${range.min} to ${range.max}, or empty for no target.`;
  function commit(raw: string, badInput = false) {
    // A number field reports "" for text it cannot read (such as "3e"):
    // that is a typo, not a request to remove the goal.
    if (badInput) {
      setError(rangeError);
      return;
    }
    const t = raw.trim();
    if (t === '') {
      setError(null);
      if (value !== null) onSave(null);
      return;
    }
    const n = Number(t);
    if (!Number.isInteger(n) || n < range.min || n > range.max) {
      setError(rangeError);
      return;
    }
    setError(null);
    if (n !== value) onSave(n);
  }
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error ?? undefined} className="max-w-xs">
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={range.min}
        max={range.max}
        placeholder="No target"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value, e.target.validity.badInput)}
        aria-invalid={error ? true : undefined}
      />
    </Field>
  );
}

export function GoalFields({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <div className="flex flex-wrap gap-4">
      <GoalInput
        id="goal-questions"
        label="Questions a day"
        hint="Saved, solved, attempted, reviewed or opened with the timer running. Each question counts once a day."
        value={settings.dailyGoalQuestions}
        range={GOAL_QUESTION_RANGE}
        onSave={(v) => void save({ dailyGoalQuestions: v })}
      />
      <GoalInput
        id="goal-minutes"
        label="Active minutes a day"
        hint="The tracker's estimate of time on question pages."
        value={settings.dailyGoalMinutes}
        range={GOAL_MINUTE_RANGE}
        onSave={(v) => void save({ dailyGoalMinutes: v })}
      />
    </div>
  );
}

const PERMISSION: { permissions: ['notifications'] } = { permissions: ['notifications'] };

export function ReminderFields({ settings, save }: { settings: Settings; save: Save }) {
  const [granted, setGranted] = useState<boolean | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const check = () => void browser.permissions.contains(PERMISSION).then((g) => live && setGranted(g));
    check();
    browser.permissions.onAdded.addListener(check);
    browser.permissions.onRemoved.addListener(check);
    return () => {
      live = false;
      browser.permissions.onAdded.removeListener(check);
      browser.permissions.onRemoved.removeListener(check);
    };
  }, []);

  function toggle(on: boolean) {
    setStatus(null);
    if (!on) {
      void save({ revisionReminders: false });
      // Give the permission back when it is no longer used.
      void browser.permissions.remove(PERMISSION).then(() => setGranted(false), () => undefined);
      return;
    }
    // Must run straight from the click: Chrome only shows its prompt for a user action.
    browser.permissions.request(PERMISSION).then(
      (ok) => {
        setGranted(ok);
        if (ok) void save({ revisionReminders: true });
        else setStatus('Chrome did not grant the notifications permission, so reminders stay off.');
      },
      () => setStatus('Chrome could not ask for the notifications permission.'),
    );
  }

  async function test() {
    setStatus(null);
    try {
      const r = (await browser.runtime.sendMessage({ type: 'reminder.test' })) as string | { error: string };
      if (typeof r === 'object' && r && 'error' in r) setStatus(`Could not show a reminder: ${r.error}`);
      else if (r === 'shown') setStatus('Sent. If nothing appeared, check that notifications are allowed for Chrome in your system settings.');
      else setStatus('Reminders are off.');
    } catch (e) {
      setStatus(`Could not show a reminder: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const on = settings.revisionReminders && granted !== false;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={on} onChange={(e) => toggle(e.target.checked)} />
        <span>
          Remind me once a day when revisions are due or my daily goal is not met
          <span className="block text-xs text-muted">Chrome will ask for permission to show notifications. Nothing is sent anywhere.</span>
        </span>
      </label>
      {settings.revisionReminders && granted === false && (
        <p className="text-xs text-danger" role="alert">
          Chrome's notifications permission was removed, so reminders cannot show. Tick the box again to grant it.
        </p>
      )}
      {on && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Time" htmlFor="reminder-hour" className="max-w-[10rem]">
            <Select id="reminder-hour" value={settings.reminderHour} onChange={(e) => void save({ reminderHour: Number(e.target.value) })}>
              {REMINDER_HOURS.map((h) => (
                <option key={h} value={h}>
                  {formatHour(h)}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={() => void test()}>Show a test reminder</Button>
        </div>
      )}
      {status && (
        <p className="text-xs text-muted" role="status">
          {status}
        </p>
      )}
    </div>
  );
}

export function GoalMeter({ label, value, target }: { label: string; value: number; target: number }) {
  const pct = Math.min(100, Math.round((value / target) * 100));
  return (
    <div>
      <div className="flex justify-between">
        <span className="text-muted">{label}</span>
        <span className="tabular-nums">
          {value.toLocaleString()} / {target.toLocaleString()}
        </span>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(value, target)}
      >
        <div className="h-full rounded-full bg-sunset transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}


const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const FULL_DATE = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** Overview card: today's progress, the last seven days and the goal streak. */
export function GoalCard({ study, settingsHref }: { study: StudySummary; settingsHref: string }) {
  const { goal, today } = study;
  if (!hasGoal(goal)) {
    return (
      <Card label="Daily goal" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <div>
          <div className="font-medium">Daily goal</div>
          <p className="text-muted">Set a number of questions or active minutes for each day, and optional reminders.</p>
        </div>
        <a href={settingsHref} className="text-accent hover:underline">
          Set a daily goal
        </a>
      </Card>
    );
  }
  return (
    <Card label="Daily goal" className="p-5">
      <SectionTitle
        description={
          <>
            {describeGoal(goal)}, counted from what you record. Past days are checked against the current goal.{' '}
            <a href={settingsHref} className="text-accent hover:underline">
              Change
            </a>
          </>
        }
      >
        Daily goal
      </SectionTitle>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3 text-sm">
          {goal.questions !== null && <GoalMeter label="Questions today" value={today.practised} target={goal.questions} />}
          {goal.minutes !== null && <GoalMeter label="Active minutes today" value={today.activeMinutes} target={goal.minutes} />}
          <p className="text-xs text-muted">
            {today.met ? 'Met today.' : 'Not met yet today.'} Goal streak:{' '}
            <span className="font-medium text-text tabular-nums">
              {study.goalStreak} day{study.goalStreak === 1 ? '' : 's'}
            </span>
          </p>
        </div>
        <div>
          <div className="mb-2 text-xs text-muted">
            Met on {study.metThisWeek} of the last 7 days
          </div>
          <ol className="grid grid-cols-7 gap-1.5" aria-label="Daily goal, last 7 days">
            {study.week.map((d) => {
              const date = parseDayKey(d.date);
              const detail = [
                goal.questions !== null ? `${d.practised} of ${goal.questions} questions` : null,
                goal.minutes !== null ? `${d.activeMinutes} of ${goal.minutes} minutes` : null,
              ]
                .filter(Boolean)
                .join(', ');
              const label = `${FULL_DATE.format(date)}: ${d.met ? 'met' : 'not met'} (${detail})`;
              return (
                <li key={d.date} className="flex flex-col items-center gap-1" title={label}>
                  <span
                    className={`flex h-8 w-full items-center justify-center rounded-full border text-xs font-semibold ${
                      d.met ? 'border-transparent bg-sunset text-sun-fg' : 'border-border text-subtle'
                    }`}
                    aria-hidden="true"
                  >
                    {d.met ? '✓' : '–'}
                  </span>
                  <span className="text-[11px] text-muted" aria-hidden="true">
                    {WEEKDAY.format(date)}
                  </span>
                  <span className="sr-only">{label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Card>
  );
}
