/** Overview checklist: what is left to set up, worked out from real state. */
import { useEffect, useState } from 'react';
import { checklistItems } from '../core/checklist';
import { hasGoal, goalFromSettings } from '../core/study';
import { Button, Card, SectionTitle } from '../ui/components';
import { href } from '../ui/router';
import { useGithub } from '../ui/useGithub';
import { useSettings } from '../ui/useSettings';

function usePinned(): boolean | null {
  const [pinned, setPinned] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void browser.action
        .getUserSettings()
        .then((s) => live && setPinned(!!s.isOnToolbar))
        .catch(() => live && setPinned(null));
    read();
    // Re-check when the tab regains focus (the user may have pinned it meanwhile).
    window.addEventListener('focus', read);
    return () => {
      live = false;
      window.removeEventListener('focus', read);
    };
  }, []);
  return pinned;
}

export function GettingStarted({ questions }: { questions: number }) {
  const [settings, save] = useSettings();
  const gh = useGithub();
  const pinned = usePinned();
  if (!settings || !gh || settings.checklistDismissed) return null;

  const items = checklistItems({
    pinned,
    questions,
    hasHandle: !!(settings.leetcodeUsername || settings.codeforcesHandle),
    hasGoal: hasGoal(goalFromSettings(settings)),
    githubConnected: !!gh.config,
    backedUp: !!settings.lastBackupAt,
  });
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;

  return (
    <Card label="Getting started" className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle
          description={
            <>
              {done} of {items.length} done.{' '}
              {!settings.setupDone && (
                <a href={href('/welcome')} className="text-accent hover:underline">
                  Run the one-minute setup
                </a>
              )}
            </>
          }
        >
          Getting started
        </SectionTitle>
        <Button variant="ghost" onClick={() => void save({ checklistDismissed: true })}>
          Hide
        </Button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3 rounded-md border border-border px-3 py-2.5 text-sm">
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                item.done ? 'border-transparent bg-accent text-accent-fg' : 'border-border-strong'
              }`}
              aria-hidden="true"
            >
              {item.done ? '✓' : ''}
            </span>
            <span className="min-w-0">
              <span className={item.done ? 'text-muted line-through' : 'font-medium'}>
                {item.to && !item.done ? (
                  <a href={href(item.to)} className="hover:underline">
                    {item.label}
                  </a>
                ) : (
                  item.label
                )}
              </span>
              <span className="sr-only">{item.done ? ' (done)' : ' (to do)'}</span>
              {!item.done && <span className="block text-xs text-muted">{item.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
