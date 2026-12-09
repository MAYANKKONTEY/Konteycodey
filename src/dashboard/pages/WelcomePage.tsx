/**
 * First-run setup, opened once when the extension is installed (and from
 * the Overview's checklist). Every step is optional and saved as you go,
 * so leaving half way keeps what was chosen.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { Settings } from '../../core/settings';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { Button, Card, Field, Input } from '../../ui/components';
import { href, navigate } from '../../ui/router';
import { GoalFields, ReminderFields } from '../../ui/study';
import { useGithub } from '../../ui/useGithub';
import { useSettings } from '../../ui/useSettings';

const STEPS = ['Welcome', 'On question pages', 'Platform handles', 'Daily goal', 'Finish'] as const;
type Save = (patch: Partial<Settings>) => Promise<void>;

export function WelcomePage() {
  const [settings, save] = useSettings();
  const [step, setStep] = useState(0);

  useEffect(() => {
    document.getElementById('welcome-step')?.focus();
  }, [step]);

  if (!settings) return <p className="text-sm text-muted">Loading…</p>;

  const finish = async () => {
    await save({ setupDone: true });
    navigate(href('/overview'));
  };
  const last = step === STEPS.length - 1;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          Setup · step {step + 1} of {STEPS.length}
        </p>
        <ol className="grid grid-cols-5 gap-1.5" aria-label="Setup steps">
          {STEPS.map((name, i) => (
            <li key={name} className="flex flex-col gap-1">
              <span className={`h-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-surface-2'}`} aria-hidden="true" />
              <span className={`text-[11px] ${i === step ? 'text-text' : 'text-muted'}`} aria-current={i === step ? 'step' : undefined}>
                {name}
              </span>
            </li>
          ))}
        </ol>
      </header>

      <Card className="p-6">
        <div id="welcome-step" tabIndex={-1} className="flex flex-col gap-5 outline-none">
          {step === 0 && <IntroStep />}
          {step === 1 && <PageStep settings={settings} save={save} />}
          {step === 2 && <HandlesStep settings={settings} save={save} />}
          {step === 3 && <GoalStep settings={settings} save={save} />}
          {step === 4 && <FinishStep />}
        </div>
      </Card>

      <div className="flex items-center justify-between gap-3">
        {last ? (
          <span />
        ) : (
          <button type="button" className="text-sm text-muted hover:text-text" onClick={() => void finish()}>
            Skip setup
          </button>
        )}
        <div className="flex gap-2">
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Back</Button>}
          {last ? (
            <Button variant="primary" onClick={() => void finish()}>
              Go to my dashboard
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              {step === 0 ? 'Start setup' : 'Next'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function StepTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}

function IntroStep() {
  return (
    <>
      <StepTitle title="Welcome to konteyCodey">
        A record of every coding question you practise on NextWave, {PLATFORM_NAMES.leetcode}, {PLATFORM_NAMES.hackerrank},{' '}
        {PLATFORM_NAMES.codechef} and {PLATFORM_NAMES.codeforces}: time spent, results, your notes and your code, with an optional copy in your own
        GitHub repository.
      </StepTitle>
      <ul className="flex flex-col gap-2 text-sm">
        {[
          'Your library stays in this browser until you connect GitHub.',
          'konteyCodey never submits code, types in the editor or clicks anything on a platform.',
          'It is never active on exam or assessment pages.',
          'No analytics and no tracking: nothing about you is sent to the people who make konteyCodey.',
        ].map((t) => (
          <li key={t} className="flex gap-2">
            <span className="text-accent" aria-hidden="true">
              ✓
            </span>
            {t}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">Setup takes about a minute. Every step is optional and can be changed later in Settings.</p>
    </>
  );
}

function PageStep({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <>
      <StepTitle title="On question pages">
        konteyCodey recognises question pages on supported platforms. Assessment and exam pages are always skipped.
      </StepTitle>
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={settings.trackingEnabled} onChange={(e) => void save({ trackingEnabled: e.target.checked })} />
          <span>
            Time my practice automatically
            <span className="block text-xs text-muted">Counts only while the page is visible, focused and you used the keyboard or mouse recently.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={settings.showPagePill} onChange={(e) => void save({ showPagePill: e.target.checked })} />
          <span>
            Show a small card on question pages
            <span className="block text-xs text-muted">The timer, and buttons to review or save the question.</span>
          </span>
        </label>
        <fieldset className="mt-2 flex flex-col gap-2">
          <legend className="mb-1 font-medium">Saving questions</legend>
          <label className="flex items-start gap-2">
            <input type="radio" name="welcome-capture" className="mt-1" checked={settings.captureMode === 'manual'} onChange={() => void save({ captureMode: 'manual' })} />
            <span>Ask me — nothing is saved until I click Save (recommended)</span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="welcome-capture"
              className="mt-1"
              checked={settings.captureMode === 'automatic'}
              onChange={() => void save({ captureMode: 'automatic' })}
            />
            <span>Save automatically when konteyCodey verifies an Accepted result on the platform (Codeforces and LeetCode, with your handle)</span>
          </label>
        </fieldset>
      </div>
    </>
  );
}

const HANDLE_MAX = 64;
function handleError(v: string): string | null {
  if (v.length > HANDLE_MAX) return `At most ${HANDLE_MAX} characters.`;
  if (/\s/.test(v)) return 'Handles have no spaces.';
  return null;
}

function HandleInput({ id, label, value, onSave }: { id: string; label: string; value: string | null; onSave: (v: string | null) => void }) {
  const [text, setText] = useState(value ?? '');
  const error = handleError(text.trim());
  return (
    <Field label={label} htmlFor={id} error={error ?? undefined} className="max-w-xs" hint="Optional">
      <Input
        id={id}
        value={text}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = text.trim();
          if (!handleError(v) && v !== (value ?? '')) onSave(v || null);
        }}
      />
    </Field>
  );
}

function HandlesStep({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <>
      <StepTitle title="Your platform handles">
        Used to import your public history and to check your submission results while you practise. konteyCodey reads public data only: no
        passwords, no sign-in.
      </StepTitle>
      <div className="flex flex-wrap gap-4">
        <HandleInput id="welcome-leetcode" label="LeetCode username" value={settings.leetcodeUsername} onSave={(v) => void save({ leetcodeUsername: v })} />
        <HandleInput id="welcome-codeforces" label="Codeforces handle" value={settings.codeforcesHandle} onSave={(v) => void save({ codeforcesHandle: v })} />
      </div>
      <p className="text-xs text-muted">
        NextWave, HackerRank and CodeChef need no handle: questions are recorded from the pages you open. You can import past history on the{' '}
        <a href={href('/import')} className="text-accent hover:underline">
          Import page
        </a>{' '}
        later.
      </p>
    </>
  );
}

function GoalStep({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <>
      <StepTitle title="Daily goal">
        Optional. Leave both empty for no goal. Progress shows in the toolbar popup and on the Overview.
      </StepTitle>
      <GoalFields settings={settings} save={save} />
      <ReminderFields settings={settings} save={save} />
    </>
  );
}

function FinishStep() {
  const gh = useGithub();
  const [pinned, setPinned] = useState<boolean | null>(null);
  const check = () =>
    void browser.action
      .getUserSettings()
      .then((s) => setPinned(!!s.isOnToolbar))
      .catch(() => setPinned(null));
  useEffect(check, []);

  return (
    <>
      <StepTitle title="Last steps" />
      <section className="flex flex-col gap-2 text-sm" aria-label="Toolbar">
        <h2 className="font-medium">Pin konteyCodey to the toolbar</h2>
        {pinned ? (
          <p className="text-muted">
            <span className="text-accent" aria-hidden="true">
              ✓{' '}
            </span>
            Pinned. Click the icon on any question page to save it or see today's progress.
          </p>
        ) : (
          <>
            <p className="text-muted">
              Click Chrome's puzzle-piece Extensions button at the top right, then the pin next to konteyCodey. The icon is where you save
              questions and see today's progress.
            </p>
            {pinned === false && (
              <div>
                <Button onClick={check}>I pinned it</Button>
              </div>
            )}
          </>
        )}
      </section>
      <section className="flex flex-col gap-2 text-sm" aria-label="GitHub">
        <h2 className="font-medium">Connect GitHub (optional)</h2>
        {gh?.config ? (
          <p className="text-muted">
            <span className="text-accent" aria-hidden="true">
              ✓{' '}
            </span>
            Connected to {gh.config.owner}/{gh.config.repo}.
          </p>
        ) : (
          <p className="text-muted">
            Publishes your solutions and notes to a repository you own, and keeps a copy off this computer. You can do this any time from the{' '}
            <a href={href('/github')} className="text-accent hover:underline">
              GitHub page
            </a>
            .
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2 text-sm" aria-label="First question">
        <h2 className="font-medium">Practise</h2>
        <p className="text-muted">
          Open a question on NextWave (learning.ccbp.in) or another supported platform. The card on the page shows the timer and lets you save the
          question with your code and notes.
        </p>
      </section>
    </>
  );
}
