import { useMemo, useState } from 'react';
import { addDays, dailyActivity, monthKey, parseDayKey, rollup, weekStart, type DayActivity } from '../../core/analytics';
import { formatDuration, formatLocalDateTime } from '../../core/format';
import { todayKey } from '../../core/heatmap';
import { describeEvent } from '../../core/history';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { ChartCard, ColumnChart, columnTable, DataTable, formatDay, type Column } from '../../ui/charts';
import { Badge, Card, EmptyState, SectionTitle, Segmented } from '../../ui/components';
import { href } from '../../ui/router';
import { useLibrary } from '../../ui/useLibrary';

type Grain = 'day' | 'week' | 'month';
type Metric = 'solved' | 'saved' | 'attempts' | 'activeSeconds' | 'reviews';

const GRAINS: Record<Grain, { label: string; count: number }> = {
  day: { label: 'Daily', count: 30 },
  week: { label: 'Weekly', count: 12 },
  month: { label: 'Monthly', count: 12 },
};

const METRICS: Record<Metric, { label: string; body: (n: number) => string }> = {
  solved: { label: 'Solved', body: (n) => `${n} question${n === 1 ? '' : 's'} solved` },
  saved: { label: 'Saved', body: (n) => `${n} question${n === 1 ? '' : 's'} saved` },
  attempts: { label: 'Attempts', body: (n) => `${n} attempt${n === 1 ? '' : 's'} recorded` },
  activeSeconds: { label: 'Active time', body: (n) => `${formatDuration(n)} active (estimate)` },
  reviews: { label: 'Revisions', body: (n) => `${n} revision${n === 1 ? '' : 's'}` },
};

const short = (key: string) => parseDayKey(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function periods(grain: Grain, today: string): Array<{ key: string; label: string; title: string }> {
  const out: Array<{ key: string; label: string; title: string }> = [];
  if (grain === 'day') {
    for (let i = GRAINS.day.count - 1; i >= 0; i--) {
      const k = addDays(today, -i);
      out.push({ key: k, label: short(k), title: formatDay(k) });
    }
  } else if (grain === 'week') {
    const start = weekStart(today);
    for (let i = GRAINS.week.count - 1; i >= 0; i--) {
      const k = addDays(start, -7 * i);
      out.push({ key: k, label: short(k), title: `Week of ${formatDay(k)}` });
    }
  } else {
    const d = parseDayKey(today);
    for (let i = GRAINS.month.count - 1; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const k = monthKey(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`);
      out.push({
        key: k,
        label: m.toLocaleDateString(undefined, { month: 'short' }),
        title: m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      });
    }
  }
  return out;
}

export function ActivityPage() {
  const lib = useLibrary();
  const [grain, setGrain] = useState<Grain>('day');
  const [metric, setMetric] = useState<Metric>('solved');
  const today = todayKey();

  const series = useMemo(() => {
    if (!lib) return null;
    const days = dailyActivity(lib);
    const grouped: Map<string, DayActivity> = grain === 'day' ? days : new Map(rollup(days.values(), grain).map((d) => [d.date, d]));
    return periods(grain, today).map<Column>((p) => {
      const v = grouped.get(p.key)?.[metric] ?? 0;
      return { key: p.key, label: p.label, title: p.title, value: v, body: METRICS[metric].body(v) };
    });
  }, [lib, grain, metric, today]);

  if (!lib || !series) return <p className="text-sm text-muted">Loading…</p>;

  const qById = new Map(lib.questions.map((q) => [q.id, q]));
  const sessions = [...lib.sessions].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)).slice(0, 25);
  const events = [...lib.events].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
  const fmt = metric === 'activeSeconds' ? (n: number) => (n ? formatDuration(n) : '0') : (n: number) => String(Math.round(n * 10) / 10);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Activity</h1>
        <p className="mt-1 text-sm text-muted">
          Internal learning activity recorded in this browser. Imported history counts on the day it happened; the import itself does not.
        </p>
      </header>

      <ChartCard
        title={`${METRICS[metric].label} · ${GRAINS[grain].label.toLowerCase()}`}
        description={grain === 'day' ? 'Last 30 days' : grain === 'week' ? 'Last 12 weeks (Monday start)' : 'Last 12 months'}
        actions={
          <>
            <Segmented label="Period" value={grain} options={GRAINS} onChange={setGrain} />
            <Segmented label="Measure" value={metric} options={METRICS} onChange={setMetric} />
          </>
        }
        table={columnTable(series, METRICS[metric].label)}
      >
        <ColumnChart columns={series} label={`${METRICS[metric].label} per ${grain}`} format={fmt} integer={metric !== 'activeSeconds'} />
      </ChartCard>

      <Card className="p-5">
        <SectionTitle description="Sessions the tracker recorded on question pages. Time counts only while the tab is visible, focused and you are interacting.">
          Tracked sessions
        </SectionTitle>
        {sessions.length === 0 ? (
          <EmptyState title="No tracked sessions yet">Open a question on a supported platform; the tracker starts automatically on recognised question pages.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <DataTable
              columns={['Page', 'Platform', 'Active', 'Open for', 'Started', 'How']}
              rows={sessions.map((s) => {
                const q = s.questionId ? qById.get(s.questionId) : undefined;
                return [
                  q ? (
                    <a href={href(`/q/${q.id}`)} className="hover:underline">
                      {q.title}
                    </a>
                  ) : (
                    <span className="text-muted">{s.title || s.url} (not saved)</span>
                  ),
                  PLATFORM_NAMES[s.platformId as keyof typeof PLATFORM_NAMES] ?? s.platformId,
                  formatDuration(s.activeSeconds),
                  formatDuration(s.elapsedSeconds),
                  formatLocalDateTime(s.startedAt),
                  <Badge key="t">{s.trigger === 'manual' ? 'Manual' : 'Auto'}</Badge>,
                ];
              })}
            />
          </div>
        )}
      </Card>

      <Card className="p-5">
        <SectionTitle description="Append-only history of every question.">Recent history</SectionTitle>
        {events.length === 0 ? (
          <p className="text-sm text-muted">No history yet.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-border text-sm">
            {events.map((e) => {
              const q = qById.get(e.questionId);
              return (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className="min-w-0">
                    {q ? (
                      <a href={href(`/q/${q.id}`)} className="font-medium text-text hover:underline">
                        {q.title}
                      </a>
                    ) : (
                      <span className="text-muted">Deleted question</span>
                    )}{' '}
                    <span className="text-muted">— {describeEvent(e)}</span>
                    {e.via === 'import' && <span className="ml-1 text-xs text-subtle">(import)</span>}
                  </span>
                  <span className="text-xs tabular-nums text-subtle">{formatLocalDateTime(e.at)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
