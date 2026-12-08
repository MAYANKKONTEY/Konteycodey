import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { cx, Logo } from '../ui/components';
import { href } from '../ui/router';

interface NavItem {
  id: string;
  label: string;
  to?: string;
  /** Roadmap phase in which the section ships; shown instead of a link. */
  phase?: number;
}

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', phase: 4 },
  { id: 'questions', label: 'All Questions', to: '/questions' },
  { id: 'platforms', label: 'Platforms', phase: 4 },
  { id: 'subjects', label: 'Subjects', phase: 4 },
  { id: 'topics', label: 'Topics', phase: 4 },
  { id: 'languages', label: 'Languages', phase: 4 },
  { id: 'difficulty', label: 'Difficulty', phase: 4 },
  { id: 'activity', label: 'Activity', phase: 4 },
  { id: 'analytics', label: 'Analytics', phase: 6 },
  { id: 'github', label: 'GitHub', phase: 3 },
  { id: 'settings', label: 'Settings', to: '/settings' },
];

export function Sidebar({ active }: { active: string }) {
  const count = useLiveQuery(() => db.questions.count(), []);
  return (
    <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-border bg-surface px-3 py-4">
      <a href={href('/questions')} className="mb-5 flex items-center gap-2 px-2">
        <Logo size={26} />
        <span className="text-sm font-semibold tracking-tight">konteyCodey</span>
      </a>
      <a
        href={href('/capture')}
        className="mb-4 flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent text-sm font-medium text-accent-fg hover:opacity-90"
      >
        <span aria-hidden>＋</span> New question
      </a>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {NAV.map((item) =>
          item.to ? (
            <a
              key={item.id}
              href={href(item.to)}
              aria-current={active === item.id ? 'page' : undefined}
              className={cx(
                'flex h-8 items-center justify-between rounded-md px-2 text-sm',
                active === item.id ? 'bg-surface-2 font-medium text-text' : 'text-muted hover:bg-surface-2 hover:text-text',
              )}
            >
              {item.label}
              {item.id === 'questions' && count !== undefined && <span className="text-xs tabular-nums text-subtle">{count}</span>}
            </a>
          ) : (
            <span
              key={item.id}
              title={`Ships in Phase ${item.phase} of the roadmap`}
              className="flex h-8 cursor-default items-center justify-between rounded-md px-2 text-sm text-subtle"
            >
              {item.label}
              <span className="text-[10px] uppercase tracking-wide">P{item.phase}</span>
            </span>
          ),
        )}
      </nav>
      <div className="mt-auto px-2 text-[11px] leading-relaxed text-subtle">
        Local-first · your data stays in this browser until you connect GitHub.
      </div>
    </aside>
  );
}
