import { useMemo, useState } from 'react';
import { breakdown, type BreakdownRow, type Dimension } from '../../core/analytics';
import { formatDuration, formatLocalDate } from '../../core/format';
import { BarList, ChartCard, DataTable } from '../../ui/charts';
import { Card, EmptyState, Segmented } from '../../ui/components';
import { href } from '../../ui/router';
import { useLibrary } from '../../ui/useLibrary';

const META: Record<Dimension, { title: string; intro: string; param: string | null }> = {
  platform: { title: 'Platforms', intro: 'Where you practise.', param: 'platform' },
  subject: { title: 'Subjects', intro: 'Broad areas such as DSA, Programming, Web or DBMS.', param: 'subject' },
  topic: {
    title: 'Topics',
    intro: 'A question with several topics counts once in each, so the totals add up to more than your question count.',
    param: 'topic',
  },
  language: {
    title: 'Languages',
    intro: 'Languages of the solutions you stored. A question solved in two languages counts in both.',
    param: 'language',
  },
  difficulty: {
    title: 'Difficulty',
    intro: 'Normalized difficulty. Numeric ratings (Codeforces, CodeChef) stay “Custom” — they are never mapped to Easy/Medium/Hard.',
    param: 'difficulty',
  },
};

type Metric = 'questions' | 'solved' | 'success' | 'time';
const METRICS: Record<Metric, string> = { questions: 'Questions', solved: 'Solved', success: 'Success rate', time: 'Active time' };
const METRIC_OPTIONS = Object.fromEntries(Object.entries(METRICS).map(([k, label]) => [k, { label }])) as Record<Metric, { label: string }>;

function value(r: BreakdownRow, m: Metric): number | null {
  switch (m) {
    case 'questions':
      return r.questions;
    case 'solved':
      return r.solved;
    case 'success':
      return r.successRate;
    case 'time':
      return r.activeSeconds || null;
  }
}

function display(n: number, m: Metric): string {
  return m === 'success' ? `${Math.round(n)}%` : m === 'time' ? formatDuration(n) : String(n);
}

export function BreakdownPage({ dim }: { dim: Dimension }) {
  const lib = useLibrary();
  const [metric, setMetric] = useState<Metric>('questions');
  const rows = useMemo(() => (lib ? breakdown(lib, dim) : []), [lib, dim]);
  const meta = META[dim];

  if (!lib) return <p className="text-sm text-muted">Loading…</p>;

  const link = (r: BreakdownRow) =>
    meta.param && !r.key.startsWith('(') && !r.key.startsWith('other:') ? href('/questions', { [meta.param]: r.key }) : undefined;

  const chartRows = rows
    .map((r) => ({ r, v: value(r, metric) }))
    .filter((x): x is { r: BreakdownRow; v: number } => x.v !== null)
    .sort((a, b) => b.v - a.v)
    .slice(0, 15)
    .map(({ r, v }) => ({
      key: r.key,
      label: r.label,
      value: v,
      display: display(v, metric),
      detail: `${r.label}: ${r.solved} of ${r.questions} solved`,
      href: link(r),
    }));
  const hidden = rows.length - chartRows.length;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">{meta.title}</h1>
        <p className="mt-1 text-sm text-muted">{meta.intro}</p>
      </header>

      {rows.length === 0 ? (
        <Card>
          <EmptyState title="No questions yet">Breakdowns appear as soon as you save questions.</EmptyState>
        </Card>
      ) : (
        <>
          <ChartCard
            title={`${METRICS[metric]} by ${meta.title.toLowerCase()}`}
            description={
              metric === 'success'
                ? 'Accepted ÷ questions with a known outcome. Groups where no outcome is known are left out.'
                : metric === 'time'
                  ? 'Tracked or self-reported active time. Groups with no time recorded are left out.'
                  : hidden > 0
                    ? `Top 15 of ${rows.length}. The table lists all of them.`
                    : undefined
            }
            actions={
              <Segmented label="Measure" value={metric} options={METRIC_OPTIONS} onChange={setMetric} />
            }
            table={<BreakdownTable rows={rows} link={link} />}
          >
            <BarList rows={chartRows} max={metric === 'success' ? 100 : undefined} emptyText="Not enough data for this measure yet." />
          </ChartCard>

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">All {meta.title.toLowerCase()}</h2>
            <BreakdownTable rows={rows} link={link} />
          </Card>
        </>
      )}
    </div>
  );
}

function BreakdownTable({ rows, link }: { rows: BreakdownRow[]; link: (r: BreakdownRow) => string | undefined }) {
  return (
    <div className="overflow-x-auto">
      <DataTable
        columns={['Name', 'Questions', 'Solved', 'Success', 'Avg attempts', 'Active time', 'Avg time', 'Last activity']}
        rows={rows.map((r) => {
          const to = link(r);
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
            r.activeSeconds ? formatDuration(r.activeSeconds) : '—',
            r.avgActiveSeconds === null ? '—' : formatDuration(r.avgActiveSeconds),
            formatLocalDate(r.lastActivity),
          ];
        })}
      />
    </div>
  );
}
