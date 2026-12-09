import { useLiveQuery } from 'dexie-react-hooks';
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
  return (
    <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface px-3 py-4">
      <a href={href('/overview')} className="mb-5 flex items-center gap-2 px-2">
        <Logo size={26} />
        <span className="text-sm font-semibold tracking-tight">konteyCodey</span>
      </a>
      <a
        href={href('/capture')}
        className="mb-4 flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent text-sm font-medium text-accent-fg hover:opacity-90"
      >
        <span aria-hidden>＋</span> New question
      </a>
      <nav aria-label="Main" className="flex flex-col gap-3">
        {GROUPS.map((g, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            {g.label && <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-subtle">{g.label}</div>}
            {g.items.map((item) => (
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
      <div className="mt-auto px-2 pt-4 text-[11px] leading-relaxed text-subtle">
        {gh?.config
          ? `Local-first · synced to ${gh.config.owner}/${gh.config.repo}`
          : 'Local-first · your data stays in this browser until you connect GitHub.'}
      </div>
    </aside>
  );
}
