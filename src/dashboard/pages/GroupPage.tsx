import { useMemo, useState } from 'react';
import {
  acceptedSubmissions,
  breakdown,
  DIMENSIONS,
  labelFor,
  monthlyProgress,
  parseDayKey,
  practisedTopics,
  sliceFor,
  statusCounts,
  totals,
  type BreakdownRow,
  type DayActivity,
  type Dimension,
} from '../../core/analytics';
import { formatDuration, formatLocalDate } from '../../core/format';
import { todayKey } from '../../core/heatmap';
import { STATUS_LABELS } from '../../core/taxonomy';
import { BarList, ChartCard, ColumnChart, columnTable, DataTable, StatTile, type Column } from '../../ui/charts';
import { Card, EmptyState, SectionTitle, Segmented } from '../../ui/components';
import { href } from '../../ui/router';
import { useLibrary } from '../../ui/useLibrary';

/** Dashboard section of each dimension, e.g. `#/platforms`. */
export const SECTION_OF: Record<Dimension, string> = {
  platform: 'platforms',
  subject: 'subjects',
  topic: 'topics',
  language: 'languages',
  difficulty: 'difficulty',
};

const NOUN: Record<Dimension, { one: string; many: string }> = {
  platform: { one: 'Platform', many: 'Platforms' },
  subject: { one: 'Subject', many: 'Subjects' },
  topic: { one: 'Topic', many: 'Topics' },
  language: { one: 'Language', many: 'Languages' },
  difficulty: { one: 'Difficulty', many: 'Difficulty' },
};

/** Query parameter the All Questions page filters by for each dimension. */
const PARAM: Record<Dimension, string> = {
  platform: 'platform',
  subject: 'subject',
  topic: 'topic',
  language: 'language',
  difficulty: 'difficulty',
};

/** Value usable as a question-list filter, or null for groups the list cannot filter by. */
function filterValue(dim: Dimension, key: string): string | null {
  if (key.startsWith('(')) return null;
  if (dim === 'platform' && key.startsWith('other:')) return 'other';
  return key;
}

/** Link to the detail page of a group, or undefined for placeholder groups such as "(no topic)". */
export function groupHref(dim: Dimension, key: string): string | undefined {
  return key.startsWith('(') ? undefined : href(`/${SECTION_OF[dim]}/${encodeURIComponent(key)}`);
}

type Metric = 'solved' | 'saved' | 'attempts' | 'activeSeconds';
const METRICS: Record<Metric, { label: string; body: (n: number) => string }> = {
  solved: { label: 'Solved', body: (n) => `${n} question${n === 1 ? '' : 's'} solved` },
  saved: { label: 'Saved', body: (n) => `${n} question${n === 1 ? '' : 's'} saved` },
  attempts: { label: 'Attempts', body: (n) => `${n} attempt${n === 1 ? '' : 's'} recorded` },
  activeSeconds: { label: 'Active time', body: (n) => `${formatDuration(n)} active (estimate)` },
};

function monthColumns(months: DayActivity[], metric: Metric): Column[] {
  return months.map((m) => {
    const d = parseDayKey(`${m.date}-01`);
    const v = m[metric];
    return {
      key: m.date,
      label: d.toLocaleDateString(undefined, { month: 'short' }),
      title: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      value: v,
      body: METRICS[metric].body(v),
    };
  });
}

export function GroupPage({ dim, groupKey }: { dim: Dimension; groupKey: string }) {
  const lib = useLibrary();
  const [metric, setMetric] = useState<Metric>('solved');
  const today = todayKey();
  const label = labelFor(dim, groupKey);

  const data = useMemo(() => {
    if (!lib) return null;
    const slice = sliceFor(lib, dim, groupKey);
    return {
      slice,
      t: totals(slice),
      accepted: acceptedSubmissions(slice.attempts),
      months: monthlyProgress(slice, today, 12),
      statuses: statusCounts(slice.questions),
      topics: dim === 'topic' ? null : practisedTopics(slice),
      subs: DIMENSIONS.filter((d) => d !== dim).map((d) => ({ dim: d, rows: breakdown(slice, d) })),
      last: slice.questions.map((q) => q.updatedAt).sort().pop() ?? null,
    };
  }, [lib, dim, groupKey, today]);

  if (!lib || !data) return <p className="text-sm text-muted">Loading…</p>;

  const filter = filterValue(dim, groupKey);
  const listHref = (extra: Record<string, string> = {}) => (filter ? href('/questions', { [PARAM[dim]]: filter, ...extra }) : undefined);
  const header = (
    <header>
      <p className="text-xs text-muted">
        <a href={href(`/${SECTION_OF[dim]}`)} className="hover:underline">
          {NOUN[dim].many}
        </a>{' '}
        / {label}
      </p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight">{label}</h1>
    </header>
  );

  if (data.slice.questions.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Card>
          <EmptyState title="No questions here">Nothing in your library belongs to this {NOUN[dim].one.toLowerCase()} yet.</EmptyState>
        </Card>
      </div>
    );
  }

  const { t } = data;
  const columns = monthColumns(data.months, metric);
  const fmt = metric === 'activeSeconds' ? (n: number) => (n ? formatDuration(n) : '0') : (n: number) => String(Math.round(n * 10) / 10);
  const languages = data.subs.find((s) => s.dim === 'language');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {header}
        {listHref() && (
          <a href={listHref()} className="text-sm text-accent hover:underline">
            Show the {t.questions} question{t.questions === 1 ? '' : 's'} →
          </a>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Questions" value={t.questions} sub={`${t.withNotes} with notes`} />
        <StatTile label="Solved" value={t.solved} sub={`${t.attempted} not solved yet`} />
        <StatTile
          label="Success rate"
          value={t.successRate === null ? '—' : `${Math.round(t.successRate)}%`}
          sub="of questions with a known outcome"
          title="Accepted ÷ questions whose status is known. Unknown outcomes are left out."
        />
        <StatTile
          label="Accepted submissions"
          value={t.attempts ? data.accepted : '—'}
          sub={t.attempts ? `of ${t.attempts} recorded` : 'No attempts recorded'}
        />
        <StatTile
          label="Active time"
          value={t.totalActiveSeconds ? formatDuration(t.totalActiveSeconds) : '—'}
          sub={t.avgActiveSeconds ? `${formatDuration(t.avgActiveSeconds)} per timed question` : 'Tracked or entered by you'}
          title="Tracker estimate (visible, focused, recent input) or your own entries"
        />
        <StatTile label="Last activity" value={data.last ? formatLocalDate(data.last) : '—'} />
      </div>

      <ChartCard
        title={`${METRICS[metric].label} per month`}
        description="Last 12 months. Imported history counts in the month it happened."
        actions={<Segmented label="Measure" value={metric} options={METRICS} onChange={setMetric} />}
        table={columnTable(columns, METRICS[metric].label)}
      >
        <ColumnChart columns={columns} label={`${METRICS[metric].label} per month for ${label}`} format={fmt} integer={metric !== 'activeSeconds'} />
      </ChartCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle description="Recorded outcome of each question. Unknown means it was never recorded.">Outcomes</SectionTitle>
          <BarList
            rows={data.statuses.map((s) => ({
              key: s.status,
              label: STATUS_LABELS[s.status],
              value: s.count,
              href: listHref({ status: s.status }),
            }))}
          />
        </Card>

        {data.topics && (
          <Card className="p-5">
            <SectionTitle description="By number of questions, then tracked time.">Most and least practised topics</SectionTitle>
            {data.topics.most.length === 0 ? (
              <p className="text-sm text-muted">No topics recorded for these questions.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TopicList title="Most practised" rows={data.topics.most} />
                {data.topics.least.length > 0 ? (
                  <TopicList title="Least practised" rows={data.topics.least} />
                ) : (
                  <p className="text-xs text-muted">Too few topics to say which are least practised.</p>
                )}
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {data.subs
          .filter((s) => s.dim !== 'language')
          .map((s) => (
            <Card key={s.dim} className="p-5">
              <SectionTitle>{`By ${NOUN[s.dim].one.toLowerCase()}`}</SectionTitle>
              <BarList
                rows={s.rows.slice(0, 8).map((r) => ({
                  key: r.key,
                  label: r.label,
                  value: r.questions,
                  display: `${r.solved}/${r.questions}`,
                  detail: `${r.label}: ${r.solved} of ${r.questions} solved`,
                  href: groupHref(s.dim, r.key),
                }))}
              />
              {s.rows.length > 8 && <p className="mt-2 text-xs text-subtle">{s.rows.length - 8} more not shown.</p>}
            </Card>
          ))}
      </div>

      {languages && (
        <Card className="p-5">
          <SectionTitle description="Languages of the stored solutions. A question solved in two languages counts in both.">
            Language comparison
          </SectionTitle>
          <div className="overflow-x-auto">
            <DataTable
              columns={['Language', 'Questions', 'Solved', 'Success', 'Avg attempts', 'Avg time']}
              rows={languages.rows.map((r) => {
                const to = groupHref('language', r.key);
                return [
                  to ? (
                    <a href={to} className="hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    r.label
                  ),
                  r.questions,
                  r.solved,
                  r.successRate === null ? '—' : `${Math.round(r.successRate)}%`,
                  r.avgAttempts === null ? '—' : r.avgAttempts.toFixed(1),
                  r.avgActiveSeconds === null ? '—' : formatDuration(r.avgActiveSeconds),
                ];
              })}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

function TopicList({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-medium text-muted">{title}</h3>
      <ol className="flex flex-col gap-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="flex items-baseline justify-between gap-2">
            <a href={groupHref('topic', r.key)} className="truncate text-text hover:underline">
              {r.label}
            </a>
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {r.questions} q{r.activeSeconds ? ` · ${formatDuration(r.activeSeconds)}` : ''}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
