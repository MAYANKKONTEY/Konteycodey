import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../db/database';
import { cx, Logo } from '../ui/components';
import { href } from '../ui/router';
import { useGithub } from '../ui/useGithub';

interface NavItem {
  id: string;
  label: string;
  to: string;
}

const GROUPS: Array<{ label?: string; items: NavItem[] }> = [
  {
    items: [
      { id: 'overview', label: 'Overview', to: '/overview' },
      { id: 'questions', label: 'All Questions', to: '/questions' },
    ],
  },
  {
    label: 'Breakdown',
    items: [
      { id: 'platforms', label: 'Platforms', to: '/platforms' },
      { id: 'subjects', label: 'Subjects', to: '/subjects' },
      { id: 'topics', label: 'Topics', to: '/topics' },
      { id: 'languages', label: 'Languages', to: '/languages' },
      { id: 'difficulty', label: 'Difficulty', to: '/difficulty' },
    ],
  },
  {
    label: 'Progress',
    items: [
      { id: 'activity', label: 'Activity', to: '/activity' },
      { id: 'analytics', label: 'Analytics', to: '/analytics' },
      { id: 'stats', label: 'Platform stats', to: '/stats' },
      { id: 'github', label: 'GitHub', to: '/github' },
    ],
  },
  {
    items: [
      { id: 'import', label: 'Import', to: '/import' },
      { id: 'settings', label: 'Settings', to: '/settings' },
    ],
  },
];

export function Sidebar({ active }: { active: string }) {
  const count = useLiveQuery(() => db.questions.count(), []);
  const gh = useGithub();
  const ghBadge = !gh
    ? null
    : !gh.config
      ? null
      : gh.status.needsReconnect
        ? { text: '!', tone: 'text-danger', title: 'Reconnect needed' }
        : gh.pending
          ? { text: String(gh.pending), tone: 'text-subtle', title: `${gh.pending} waiting to sync` }
          : null;
  // Narrow windows (below the md breakpoint): a top bar whose menu opens on
  // request, so the page keeps the full width. Closes after each navigation.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [active]);
  return (
    <aside className="z-10 flex w-full shrink-0 flex-col border-b border-border bg-surface/90 px-3 py-3 backdrop-blur md:sticky md:top-0 md:h-screen md:w-60 md:overflow-y-auto md:border-r md:border-b-0 md:py-5">
      <div className="flex items-center gap-2 md:mb-4 md:flex-col md:items-stretch md:gap-0">
        <a href={href('/overview')} className="flex items-center gap-2 px-2 md:mb-5">
          <Logo size={30} />
          <span className="whitespace-nowrap font-display text-[1.6rem] font-bold leading-none tracking-wide md:text-[1.9rem]">
            kontey<span className="text-accent">Codey</span>
          </span>
        </a>
        <a
          href={href('/capture')}
          aria-label="New question"
          className="ml-auto flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-sunset px-3 text-sm font-medium text-sun-fg shadow-[0_6px_16px_-8px_rgb(255_123_0/0.7)] transition-[filter,transform] hover:brightness-105 active:translate-y-px sm:px-4 md:ml-0"
        >
          {/* Short label on phones so the bar fits; the accessible name stays "New question". */}
          <span aria-hidden>＋</span> New<span className="hidden sm:inline"> question</span>
        </a>
        <button
          type="button"
          className="flex h-9 shrink-0 items-center rounded-full border border-border px-3.5 text-sm text-text hover:bg-surface-2 md:hidden"
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen((o) => !o)}
        >
          Menu
        </button>
      </div>
      <nav id="main-nav" aria-label="Main" className={cx('mt-3 flex-col gap-3 md:mt-0 md:flex', menuOpen ? 'flex' : 'hidden')}>
        {GROUPS.map((g, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            {g.label && <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-subtle">{g.label}</div>}
            {g.items.map((item) => (
              <a
                key={item.id}
                href={href(item.to)}
                aria-current={active === item.id ? 'page' : undefined}
                className={cx(
                  'flex h-8 items-center justify-between rounded-full px-3 text-sm transition-colors',
                  active === item.id ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-text',
                )}
              >
                {item.label}
                {item.id === 'questions' && count !== undefined && <span className="text-xs tabular-nums text-subtle">{count}</span>}
                {item.id === 'github' && ghBadge && (
                  <span className={cx('text-xs tabular-nums', ghBadge.tone)} title={ghBadge.title}>
                    {ghBadge.text}
                  </span>
                )}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-auto hidden px-3 pt-4 text-[11px] leading-relaxed text-subtle md:block">
        {gh?.config
          ? `Local-first · synced to ${gh.config.owner}/${gh.config.repo}`
          : 'Local-first · your data stays in this browser until you connect GitHub.'}
      </div>
    </aside>
  );
}
