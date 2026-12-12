import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import {
  acceptedSubmissions,
  addDays,
  breakdown,
  commitStats,
  dailyActivity,
  isActiveDay,
  parseDayKey,
  practisedByDay,
  streaks,
  totals,
  weekStart,
  weekSummary,
  type Dimension,
  type WeekSummary,
} from '../../core/analytics';
import { formatDuration, formatLocalDateTime } from '../../core/format';
import { todayKey } from '../../core/heatmap';
import { recommendations, revisionQueue } from '../../core/insights';
import { goalFromSettings, studySummary, type StudySummary } from '../../core/study';
import { db } from '../../db/database';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { DEFAULT_REVISION_INTERVALS } from '../../core/settings';
import { BarList, ChartCard, Heatmap, heatmapTable, StatTile } from '../../ui/charts';
import { Badge, Button, Card, cx, EmptyState, SectionTitle, Segmented } from '../../ui/components';
import { href, navigate } from '../../ui/router';
import { useGithub } from '../../ui/useGithub';
import { useLibrary } from '../../ui/useLibrary';
import { GoalCard } from '../../ui/study';
import { GettingStarted } from '../GettingStarted';
import { useSettings } from '../../ui/useSettings';
import { groupHref, SECTION_OF } from './GroupPage';

export type HeatSource = 'practice' | 'commits' | 'github';

export const HEAT_SOURCES: Record<HeatSource, { label: string; unit: (n: number) => string; unitLabel: string; explain: string }> = {
  practice: {
    label: 'Practice',
    unit: (n) => `${n} question${n === 1 ? '' : 's'} practised`,
    unitLabel: 'Questions practised',
    explain:
      'Internal learning activity recorded by konteyCodey in this browser: distinct questions you saved, solved, attempted, reviewed, annotated or worked on with the tracker running. This is not GitHub data.',
  },
  commits: {
    label: 'konteyCodey commits',
    unit: (n) => `${n} commit${n === 1 ? '' : 's'}`,
    unitLabel: 'Commits',
    explain:
      'Commits konteyCodey made to your repository. A commit appears on your GitHub profile only if it is on the default branch of a non-fork repository and authored by your account.',
  },
  github: {
    label: 'GitHub contributions',
    unit: (n) => `${n} contribution${n === 1 ? '' : 's'}`,
    unitLabel: 'Contributions',
    explain:
      "Your GitHub contribution calendar as GitHub reports it (all repositories and activity types, not only konteyCodey). Private contributions are included only as counts.",
  },
};

export type PracticeMetric = 'practised' | 'solved' | 'attempts' | 'minutes';

export const PRACTICE_METRICS: Record<PracticeMetric, { label: string; unit: (n: number) => string; unitLabel: string }> = {
  practised: { label: 'Questions', unit: (n) => `${n} question${n === 1 ? '' : 's'} practised`, unitLabel: 'Questions practised' },
  solved: { label: 'Solved', unit: (n) => `${n} question${n === 1 ? '' : 's'} solved`, unitLabel: 'Questions solved' },
  attempts: { label: 'Attempts', unit: (n) => `${n} attempt${n === 1 ? '' : 's'} recorded`, unitLabel: 'Attempts recorded' },
  minutes: { label: 'Active minutes', unit: (n) => `${n} active minute${n === 1 ? '' : 's'} (estimate)`, unitLabel: 'Active minutes' },
};

const DISTRIBUTIONS: Array<{ dim: Dimension; title: string; measure: 'questions' | 'time' }> = [
  { dim: 'subject', title: 'Time by subject', measure: 'time' },
  { dim: 'difficulty', title: 'Difficulty', measure: 'questions' },
  { dim: 'platform', title: 'Platforms', measure: 'questions' },
  { dim: 'language', title: 'Languages', measure: 'questions' },
];

export function OverviewPage() {
  const lib = useLibrary();
  const gh = useGithub();
  const commits = useLiveQuery(() => db.githubCommits.toArray(), []);
  const snapshot = useLiveQuery(async () => {
    const all = await db.contributionSnapshots.toArray();
    return all.sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt))[0] ?? null;
  }, []);
  const [source, setSource] = useState<HeatSource>('practice');
  const [practiceMetric, setPracticeMetric] = useState<PracticeMetric>('practised');
  const [settings] = useSettings();
  const intervals = settings?.revisionIntervals ?? DEFAULT_REVISION_INTERVALS;
  const today = todayKey();

  const data = useMemo(() => {
    if (!lib) return null;
    const days = dailyActivity(lib);
    const active = new Set([...days.values()].filter(isActiveDay).map((d) => d.date));
    const thisWeek = weekStart(today);
    return {
      t: totals(lib),
      streak: streaks(active, today),
      practice: {
        practised: practisedByDay(lib),
        solved: new Map([...days.values()].map((d) => [d.date, d.solved])),
        attempts: new Map([...days.values()].map((d) => [d.date, d.attempts])),
        minutes: new Map([...days.values()].map((d) => [d.date, Math.round(d.activeSeconds / 60)])),
      } satisfies Record<PracticeMetric, Map<string, number>>,
      accepted: acceptedSubmissions(lib.attempts),
      topLanguage: breakdown(lib, 'language').find((r) => !r.key.startsWith('(')) ?? null,
      distributions: DISTRIBUTIONS.map((d) => ({ ...d, rows: breakdown(lib, d.dim) })),
      week: weekSummary(days, thisWeek),
      lastWeek: weekSummary(days, addDays(thisWeek, -7)),
      recs: recommendations(lib.questions, lib.attempts, lib.reviews, today, intervals),
      due: revisionQueue(lib.questions, lib.reviews, today, intervals).filter((p) => p.due <= today),
      recent: [...lib.questions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6),
      study: settings ? studySummary(lib, goalFromSettings(settings), today) : null,
    };
  }, [lib, today, intervals, settings]);

  if (!lib || !data) return <p className="text-sm text-muted">Loading…</p>;

  if (lib.questions.length === 0 && lib.sessions.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <Header />
        <GettingStarted questions={0} />
        <Card>
          <EmptyState
            title="Nothing tracked yet"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => navigate(href('/capture'))}>
                  Add a question
                </Button>
                <Button onClick={() => navigate(href('/import'))}>Import from LeetCode or Codeforces</Button>
                <Button onClick={() => navigate(href('/github'))}>Connect GitHub</Button>
              </div>
            }
          >
            Open a question on a supported platform and konteyCodey starts timing it. Save it from the page or the toolbar icon. Every
            number on this page comes from what you record — there is no sample data.
          </EmptyState>
        </Card>
      </div>
    );
  }

  const { t, streak, week, lastWeek } = data;
  const qById = new Map(lib.questions.map((q) => [q.id, q]));

  const heat = (() => {
    if (source === 'practice') return { values: data.practice[practiceMetric], weeks: 53, note: null as string | null };
    if (source === 'commits') return { values: commitStats(commits ?? []).daily, weeks: 53, note: gh?.config ? null : 'GitHub is not connected.' };
    if (!snapshot) return { values: new Map<string, number>(), weeks: 53, note: 'No contribution data yet. Connect GitHub and refresh contributions.' };
    const jan1 = `${snapshot.year}-01-01`;
    const weeks = Math.min(53, Math.ceil((parseDayKey(today).getTime() - parseDayKey(jan1).getTime()) / (7 * 86_400_000)) + 1);
    return {
      values: new Map(snapshot.days.map((d) => [d.date, d.count])),
      weeks,
      note: `${snapshot.totalContributions} contributions in ${snapshot.year} so far · fetched ${formatLocalDateTime(snapshot.fetchedAt)}`,
    };
  })();
  const src =
    source === 'practice'
      ? { ...HEAT_SOURCES.practice, unit: PRACTICE_METRICS[practiceMetric].unit, unitLabel: PRACTICE_METRICS[practiceMetric].unitLabel }
      : HEAT_SOURCES[source];

  return (
    <div className="flex flex-col gap-6">
      <Header study={data.study} />
      <GettingStarted questions={lib.questions.length} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Solved" value={t.solved} sub={`of ${t.questions} question${t.questions === 1 ? '' : 's'} · ${t.attempted} not solved yet`} />
        <StatTile
          label="Coding time"
          value={t.totalActiveSeconds ? formatDuration(t.totalActiveSeconds) : '—'}
          sub={t.avgActiveSeconds ? `${formatDuration(t.avgActiveSeconds)} per timed question` : 'Tracked or entered by you'}
          title="Tracker estimate (visible, focused, recent input) or your own entries. Not exact."
        />
        <StatTile
          label="Success rate"
          value={t.successRate === null ? '—' : `${Math.round(t.successRate)}%`}
          sub="of questions with a known outcome"
          title="Accepted ÷ questions whose status is known. Unknown outcomes are left out."
        />
        <StatTile
          label="Accepted submissions"
          value={t.attempts ? data.accepted : '—'}
          sub={t.attempts ? `of ${t.attempts} recorded attempt${t.attempts === 1 ? '' : 's'}` : 'No attempts recorded yet'}
          title="Recorded submissions with an Accepted verdict. A question accepted twice counts twice."
        />
        <StatTile label="Platforms" value={t.platforms} sub={t.platforms ? 'with saved questions' : undefined} />
        <StatTile
          label="Languages"
          value={t.languages || '—'}
          sub={data.topLanguage ? `Most used: ${data.topLanguage.label}` : 'From stored solutions'}
        />
        <StatTile label="Current streak" value={`${streak.current}d`} sub={`Longest ${streak.longest}d`} title="Consecutive days with any recorded practice" />
        <StatTile label="This week" value={week.solved} sub={`solved · ${week.activeDays}/7 active days`} />
      </div>

      {data.study && <GoalCard study={data.study} settingsHref={href('/settings')} />}

      <ChartCard
        title="Activity calendar"
        description={src.explain}
        actions={
          <>
            <Segmented label="Calendar source" value={source} options={HEAT_SOURCES} onChange={setSource} />
            {source === 'practice' && (
              <Segmented label="Practice measure" value={practiceMetric} options={PRACTICE_METRICS} onChange={setPracticeMetric} />
            )}
          </>
        }
        table={heatmapTable(heat.values, today, src.unitLabel, heat.weeks)}
      >
        <Heatmap values={heat.values} end={today} weeks={heat.weeks} unit={src.unit} label={`${src.label} calendar`} />
        {heat.note && <p className="mt-2 text-xs text-subtle">{heat.note}</p>}
      </ChartCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {data.distributions.map((d) => {
          const rows = d.rows
            .filter((r) => (d.measure === 'time' ? r.activeSeconds > 0 : r.questions > 0))
            .sort((a, b) => (d.measure === 'time' ? b.activeSeconds - a.activeSeconds : b.questions - a.questions))
            .slice(0, 6);
          return (
            <Card key={d.dim} className="p-5">
              <SectionTitle
                description={d.measure === 'time' ? 'Tracked or entered active time' : 'Questions in your library'}
              >
                <a href={href(`/${SECTION_OF[d.dim]}`)} className="hover:underline">
                  {d.title}
                </a>
              </SectionTitle>
              <BarList
                rows={rows.map((r) => ({
                  key: r.key,
                  label: r.label,
                  value: d.measure === 'time' ? r.activeSeconds : r.questions,
                  display: d.measure === 'time' ? formatDuration(r.activeSeconds) : String(r.questions),
                  detail: `${r.label}: ${r.solved} of ${r.questions} solved`,
                  href: groupHref(d.dim, r.key),
                }))}
                emptyText={d.measure === 'time' ? 'No time recorded yet.' : 'No data yet.'}
              />
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <WeeklyReport week={week} lastWeek={lastWeek} />

        <Card className="p-5">
          <SectionTitle description="Rule-based, from your own records. Each item says why it is here.">What to do next</SectionTitle>
          {data.recs.length === 0 ? (
            <p className="text-sm text-muted">No recommendations yet — they appear once there is enough data to back them.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.recs.map((r) => (
                <li key={r.id} className="text-sm">
                  <a
                    className="font-medium text-text hover:underline"
                    href={r.topic ? href('/questions', { topic: r.topic }) : r.id === 'revise-due' ? href('/analytics') : href('/questions')}
                  >
                    {r.title}
                  </a>
                  <p className="text-xs text-muted">{r.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle description={`Spaced repetition: ${intervals.join(', ')} days.`}>Due for revision</SectionTitle>
          {data.due.length === 0 ? (
            <p className="text-sm text-muted">Nothing due today. Mark a question “Needs revision” to add it to the queue.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {data.due.slice(0, 6).map((p) => {
                const q = qById.get(p.questionId)!;
                return (
                  <li key={p.questionId} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <a href={href(`/q/${q.id}`)} className="truncate text-text hover:underline">
                      {q.title}
                    </a>
                    <span className="shrink-0 text-xs text-muted">{p.overdueDays > 0 ? `${p.overdueDays}d overdue` : 'due today'}</span>
                  </li>
                );
              })}
              {data.due.length > 6 && (
                <li className="pt-2 text-xs">
                  <a href={href('/analytics')} className="text-accent hover:underline">
                    All {data.due.length} due →
                  </a>
                </li>
              )}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle>Recently updated</SectionTitle>
          <ul className="flex flex-col divide-y divide-border">
            {data.recent.map((q) => (
              <li key={q.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <a href={href(`/q/${q.id}`)} className="truncate text-text hover:underline">
                  {q.title}
                </a>
                <span className="shrink-0 text-xs text-muted">
                  {q.platformId === 'other' ? (q.platformLabel ?? 'Other') : PLATFORM_NAMES[q.platformId]}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {gh && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div className="flex items-center gap-2">
            <span className="font-medium">GitHub</span>
            {gh.config ? (
              <>
                <Badge tone={gh.status.needsReconnect || gh.failed ? 'danger' : gh.pending ? 'warning' : 'success'}>
                  {gh.status.needsReconnect ? 'Reconnect needed' : gh.failed ? `${gh.failed} failed` : gh.pending ? `${gh.pending} pending` : 'Up to date'}
                </Badge>
                <span className="text-muted">
                  {gh.config.owner}/{gh.config.repo}
                  {gh.status.lastSuccessAt && ` · last sync ${formatLocalDateTime(gh.status.lastSuccessAt)}`}
                </span>
              </>
            ) : (
              <span className="text-muted">Not connected — your library is only in this browser.</span>
            )}
          </div>
          <Button size="sm" onClick={() => navigate(href('/github'))}>
            {gh.config ? 'Open GitHub page' : 'Connect GitHub'}
          </Button>
        </Card>
      )}
    </div>
  );
}

const HERO_DATE = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Page header with today's numbers. Every number comes from recorded practice. */
function Header({ study }: { study?: StudySummary | null }) {
  const now = new Date();
  return (
    <header className="relative overflow-hidden rounded-3xl border border-border bg-surface px-5 py-6 shadow-card md:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute -top-28 -right-20 h-72 w-72 rounded-full bg-sunset opacity-25 blur-3xl" />
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
            {greeting(now)} · {HERO_DATE.format(now)}
          </p>
          <h1 className="page-title mt-2">Overview</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">Your practice at a glance. Unknown values are shown as “—”, never estimated.</p>
        </div>
        {study && (
          <dl className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:gap-3">
            <HeroStat label="Day streak" value={String(study.streak.current)} unit={study.streak.current === 1 ? 'day' : 'days'} highlight />
            <HeroStat
              label="Practised today"
              value={study.goal.questions !== null ? `${study.today.practised}/${study.goal.questions}` : String(study.today.practised)}
              unit={study.goal.questions !== null ? 'goal' : study.today.practised === 1 ? 'question' : 'questions'}
            />
            <HeroStat label="Active today" value={study.today.activeMinutes ? String(study.today.activeMinutes) : '—'} unit={study.today.activeMinutes ? 'min' : ''} />
          </dl>
        )}
      </div>
    </header>
  );
}

function HeroStat({ label, value, unit, highlight = false }: { label: string; value: string; unit: string; highlight?: boolean }) {
  return (
    <div className={cx('min-w-0 rounded-2xl border px-3 py-2.5 sm:min-w-[6.5rem] sm:px-3.5', highlight ? 'border-transparent bg-sunset text-sun-fg' : 'border-border bg-surface-2')}>
      <dt className={cx('text-[11px] font-medium leading-tight', highlight ? 'text-sun-fg' : 'text-muted')}>{label}</dt>
      <dd className="mt-1 whitespace-nowrap font-pixel text-[22px] font-semibold leading-none tabular-nums sm:text-[26px]">
        {value}
        {unit && <span className="ml-1 font-sans text-xs font-medium">{unit}</span>}
      </dd>
    </div>
  );
}

function delta(now: number, before: number): string {
  if (now === before) return 'same as last week';
  return `${now > before ? '+' : '−'}${Math.abs(now - before)} vs last week`;
}

export function WeeklyReport({ week, lastWeek }: { week: WeekSummary; lastWeek: WeekSummary }) {
  const rows: Array<[string, number, number, (n: number) => string]> = [
    ['Questions solved', week.solved, lastWeek.solved, String],
    ['Questions saved', week.saved, lastWeek.saved, String],
    ['Attempts recorded', week.attempts, lastWeek.attempts, String],
    ['Revisions done', week.reviews, lastWeek.reviews, String],
    ['Active days', week.activeDays, lastWeek.activeDays, (n) => `${n}/7`],
  ];
  return (
    <Card className="p-5">
      <SectionTitle description={`Week of ${week.start} (Monday start), compared with the week before.`}>Weekly report</SectionTitle>
      <dl className="grid grid-cols-1 gap-2 text-sm">
        {rows.map(([label, now, before, fmt]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular-nums">
              <span className="font-medium text-text">{fmt(now)}</span> <span className="text-xs text-subtle">{delta(now, before)}</span>
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">Tracked active time</dt>
          <dd className="tabular-nums">
            <span className="font-medium text-text">{week.activeSeconds ? formatDuration(week.activeSeconds) : '—'}</span>{' '}
            <span className="text-xs text-subtle">last week {lastWeek.activeSeconds ? formatDuration(lastWeek.activeSeconds) : '—'}</span>
          </dd>
        </div>
      </dl>
    </Card>
  );
}
