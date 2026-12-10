/**
 * Platform stats: numbers the platforms report about your public profile
 * (LeetCode, Codeforces), next to what your konteyCodey library holds.
 * Platform numbers are always labelled with their source and fetch time and
 * never mixed into konteyCodey's own analytics.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatLocalDateTime } from '../../core/format';
import { isStale, type CodeforcesProfile, type LeetCodeProfile, type StatsPlatform, type StoredProfile } from '../../core/platform-stats';
import { db } from '../../db/database';
import { getStoredProfile, refreshProfile } from '../../db/platform-stats';
import { PlatformApiError, type FetchLike } from '../../platforms/api/http';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { ChartCard, LineChart, lineTable, StatTile, type LinePoint } from '../../ui/charts';
import { Badge, Button, Card, SectionTitle } from '../../ui/components';
import { href } from '../../ui/router';
import { GoalMeter } from '../../ui/study';
import { useSettings } from '../../ui/useSettings';

const fetchImpl: FetchLike = (i, init) => fetch(i, init);
const num = (n: number) => n.toLocaleString();

export function StatsPage() {
  const [settings] = useSettings();
  if (!settings) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Platform stats</h1>
        <p className="mt-1 text-sm text-muted">
          What LeetCode and Codeforces report about your public profile. These numbers come from the platforms, not from your konteyCodey library,
          and are refreshed when older than six hours.
        </p>
      </header>
      <PlatformSection platform="leetcode" handle={settings.leetcodeUsername} />
      <PlatformSection platform="codeforces" handle={settings.codeforcesHandle} />
      <p className="text-xs text-muted">
        NextWave, HackerRank and CodeChef have no public profile data konteyCodey can read, so their numbers come only from what you record.
      </p>
    </div>
  );
}

type Load = { stored: StoredProfile | null; loading: boolean; error: string | null };

const sameHandle = (a: string | null, b: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

function useProfile(platform: StatsPlatform, handle: string | null) {
  const [state, setState] = useState<Load>({ stored: null, loading: false, error: null });
  // The handle shown now. A fetch started for another handle (changed in
  // another tab meanwhile) must not put its numbers under this one.
  const current = useRef(handle);
  current.current = handle;

  const refresh = async (h: string) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const stored = await refreshProfile(platform, h, fetchImpl);
      if (sameHandle(current.current, h)) setState({ stored, loading: false, error: null });
    } catch (e) {
      const msg = e instanceof PlatformApiError ? e.message : `Could not reach ${PLATFORM_NAMES[platform]}.`;
      if (sameHandle(current.current, h)) setState((s) => ({ ...s, loading: false, error: msg }));
    }
  };

  useEffect(() => {
    if (!handle) {
      setState({ stored: null, loading: false, error: null });
      return;
    }
    let live = true;
    void getStoredProfile(platform, handle).then((stored) => {
      if (!live) return;
      setState({ stored, loading: false, error: null });
      if (!stored || isStale(stored.fetchedAt, new Date())) void refresh(handle);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, handle]);

  const stored = state.stored && sameHandle(state.stored.handle, handle) ? state.stored : null;
  return { ...state, stored, refresh: () => handle && refresh(handle) };
}

function PlatformSection({ platform, handle }: { platform: StatsPlatform; handle: string | null }) {
  const name = PLATFORM_NAMES[platform];
  const { stored, loading, error, refresh } = useProfile(platform, handle);
  const local = useLiveQuery(async () => {
    const qs = await db.questions.where('platformId').equals(platform).toArray();
    return { saved: qs.length, solved: qs.filter((q) => q.status === 'accepted').length };
  }, [platform]);

  if (!handle) {
    return (
      <Card label={name} className="p-5">
        <SectionTitle>{name}</SectionTitle>
        <p className="text-sm text-muted">
          Add your {platform === 'leetcode' ? 'LeetCode username' : 'Codeforces handle'} on the{' '}
          <a href={href('/import')} className="text-accent hover:underline">
            Import page
          </a>{' '}
          to see your public profile numbers here.
        </p>
      </Card>
    );
  }

  return (
    <Card label={name} className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-text">
            {name} · {handle}
          </h2>
          <p className="mt-0.5 text-xs text-muted" role="status">
            {stored ? (
              <>
                From {stored.source} · fetched {formatLocalDateTime(stored.fetchedAt)}
              </>
            ) : loading ? (
              `Fetching from ${name}…`
            ) : (
              'Not fetched yet.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge>Platform data</Badge>
          <Button size="sm" onClick={() => void refresh()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>
      {error && (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
          {stored ? ' Showing the last numbers fetched.' : ''}
        </p>
      )}
      {stored?.profile.kind === 'leetcode' && <LeetCodeStats p={stored.profile} />}
      {stored?.profile.kind === 'codeforces' && <CodeforcesStats p={stored.profile} />}
      {local && (
        <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
          In your konteyCodey library: {local.saved} {name} question{local.saved === 1 ? '' : 's'}, {local.solved} solved.{' '}
          {stored && local.saved === 0 && (
            <a href={href('/import')} className="text-accent hover:underline">
              Import your history
            </a>
          )}
        </p>
      )}
    </Card>
  );
}

function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{children}</div>;
}

function LeetCodeStats({ p }: { p: LeetCodeProfile }) {
  return (
    <div className="flex flex-col gap-5">
      <Tiles>
        <StatTile label="Solved" value={num(p.solved)} sub={p.totalQuestions !== null ? `of ${num(p.totalQuestions)} questions on LeetCode` : undefined} />
        <StatTile label="Ranking" value={p.ranking !== null ? `#${num(p.ranking)}` : '—'} sub="LeetCode profile ranking" />
        <StatTile
          label="Contest rating"
          value={p.contest ? num(p.contest.rating) : '—'}
          sub={p.contest ? `${p.contest.attended} contest${p.contest.attended === 1 ? '' : 's'}` : 'No rated contests'}
        />
        <StatTile
          label="Contest standing"
          value={p.contest?.topPercentage != null ? `Top ${p.contest.topPercentage}%` : '—'}
          sub={p.contest?.globalRanking != null ? `#${num(p.contest.globalRanking)} worldwide` : undefined}
        />
      </Tiles>
      <div className="grid gap-4 md:grid-cols-3" aria-label="Solved by difficulty">
        {p.byDifficulty.map((d) =>
          d.total !== null ? (
            <GoalMeter key={d.difficulty} label={d.difficulty} value={d.solved} target={d.total} />
          ) : (
            <div key={d.difficulty} className="text-sm">
              {d.difficulty}: {num(d.solved)}
            </div>
          ),
        )}
      </div>
    </div>
  );
}

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function CodeforcesStats({ p }: { p: CodeforcesProfile }) {
  const points: LinePoint[] = p.history.map((h) => {
    const delta = h.newRating - h.oldRating;
    return {
      key: String(h.contestId),
      at: Date.parse(h.at),
      value: h.newRating,
      title: h.contestName,
      body: `${DAY.format(new Date(h.at))} · rating ${h.newRating} (${delta >= 0 ? '+' : ''}${delta}) · place ${num(h.rank)}`,
    };
  });
  return (
    <div className="flex flex-col gap-5">
      <Tiles>
        <StatTile label="Rating" value={p.rating !== null ? num(p.rating) : '—'} sub={p.rank ?? 'Unrated'} />
        <StatTile label="Max rating" value={p.maxRating !== null ? num(p.maxRating) : '—'} sub={p.maxRank ?? undefined} />
        <StatTile label="Rated contests" value={p.history.length} />
        <StatTile
          label="Last contest"
          value={p.history.length ? DAY.format(new Date(p.history[p.history.length - 1]!.at)) : '—'}
          sub={p.history.length ? p.history[p.history.length - 1]!.contestName : undefined}
        />
      </Tiles>
      {points.length > 1 && (
        <ChartCard
          title="Rating history"
          description="Your Codeforces rating after each rated contest."
          table={lineTable(points, ['Contest', 'Rating after'])}
        >
          <LineChart points={points} label="Codeforces rating history" />
        </ChartCard>
      )}
    </div>
  );
}
