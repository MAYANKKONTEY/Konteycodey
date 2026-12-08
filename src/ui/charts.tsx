/**
 * Small, dependency-free charts for the dashboard.
 *
 * Rules followed (dataviz skill): one hue per chart, sequential ramps only for
 * magnitude, thin marks with 4px rounded data ends anchored to the baseline,
 * a single y-axis, recessive grid, text in text colours (never the series
 * colour), a hover/focus tooltip on every mark, and a table view for every
 * chart so nothing depends on colour or on a pointer.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { parseDayKey } from '../core/analytics';
import { heatCells, type HeatCell } from '../core/heatmap';
import { Button, Card, cx } from './components';

// ---------------------------------------------------------------------------
// Frame with a chart / table toggle
// ---------------------------------------------------------------------------

export function ChartCard({
  title,
  description,
  actions,
  table,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Accessible table equivalent of the chart. */
  table?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cx('p-5', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-text">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {table && (
            <Button size="sm" variant="ghost" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
              {asTable ? 'Show chart' : 'Show table'}
            </Button>
          )}
        </div>
      </div>
      {asTable && table ? <div className="max-h-80 overflow-auto">{table}</div> : children}
    </Card>
  );
}

export function DataTable({ columns, rows }: { columns: string[]; rows: Array<Array<ReactNode>> }) {
  if (rows.length === 0) return <p className="text-sm text-muted">No data yet.</p>;
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-surface text-xs text-muted">
        <tr className="border-b border-border">
          {columns.map((c, i) => (
            <th key={c} scope="col" className={cx('px-2 py-1.5 font-medium', i > 0 && 'text-right')}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-border last:border-0">
            {r.map((cell, j) => (
              <td key={j} className={cx('px-2 py-1.5', j > 0 ? 'text-right tabular-nums text-muted' : 'text-text')}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Shared tooltip
// ---------------------------------------------------------------------------

interface Tip {
  x: number;
  y: number;
  title: string;
  body: string;
}

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs shadow-lg"
      style={{ left: tip.x, top: tip.y - 8 }}
    >
      <div className="font-medium text-text">{tip.title}</div>
      <div className="text-muted">{tip.body}</div>
    </div>
  );
}

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// ---------------------------------------------------------------------------
// Calendar heatmap
// ---------------------------------------------------------------------------

const CELL = 11;
const GAP = 2;
const STEP = CELL + GAP;
const LEFT = 30;
const TOP = 18;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function formatDay(key: string): string {
  return parseDayKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function Heatmap({
  values,
  end,
  weeks = 53,
  unit,
  label,
}: {
  values: ReadonlyMap<string, number>;
  /** Last day shown (YYYY-MM-DD), normally today. */
  end: string;
  weeks?: number;
  /** "3 questions practised" */
  unit: (n: number) => string;
  /** Accessible name of the chart. */
  label: string;
}) {
  const cells = heatCells(values, end, weeks);
  const byPos = new Map(cells.map((c) => [`${c.week}:${c.weekday}`, c]));
  const [active, setActive] = useState<HeatCell | null>(null);
  const [focused, setFocused] = useState(false);
  const max = cells.reduce((m, c) => Math.max(m, c.value), 0);
  const total = cells.reduce((s, c) => s + c.value, 0);
  const activeDays = cells.filter((c) => c.value > 0).length;
  const width = LEFT + weeks * STEP;
  const height = TOP + 7 * STEP;

  const monthLabels: Array<{ week: number; text: string }> = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const first = byPos.get(`${w}:0`);
    if (!first) continue;
    const m = parseDayKey(first.date).getMonth();
    if (m !== lastMonth) {
      if (w < weeks - 2) monthLabels.push({ week: w, text: MONTHS[m]! });
      lastMonth = m;
    }
  }

  const cellAt = (clientX: number, clientY: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const w = Math.floor((clientX - r.left - LEFT) / STEP);
    const d = Math.floor((clientY - r.top - TOP) / STEP);
    return byPos.get(`${w}:${d}`) ?? null;
  };

  const onKey = (e: KeyboardEvent) => {
    const cur = active ?? cells[cells.length - 1]!;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = delta[e.key];
    if (!move) return;
    e.preventDefault();
    const next = byPos.get(`${cur.week + move[0]}:${cur.weekday + move[1]}`);
    if (next) setActive(next);
  };

  const tip: Tip | null = active
    ? {
        x: LEFT + active.week * STEP + CELL / 2,
        y: TOP + active.weekday * STEP,
        title: formatDay(active.date),
        body: active.value === 0 ? 'No activity' : unit(active.value),
      }
    : null;

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          className="relative rounded-md focus-visible:outline-2 focus-visible:outline-accent"
          style={{ width }}
          tabIndex={0}
          role="group"
          aria-label={`${label}. ${activeDays} active days, ${unit(total)} in total. Use the arrow keys to read days, or Show table.`}
          onKeyDown={onKey}
          onFocus={() => {
            setFocused(true);
            setActive((a) => a ?? cells[cells.length - 1] ?? null);
          }}
          onBlur={() => {
            setFocused(false);
            setActive(null);
          }}
        >
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onMouseMove={(e) => setActive(cellAt(e.clientX, e.clientY, e.currentTarget))}
            onMouseLeave={() => !focused && setActive(null)}
          >
            {monthLabels.map((m) => (
              <text key={m.week} x={LEFT + m.week * STEP} y={11} className="fill-subtle text-[10px]">
                {m.text}
              </text>
            ))}
            {[0, 2, 4].map((d) => (
              <text key={d} x={0} y={TOP + d * STEP + CELL - 2} className="fill-subtle text-[10px]">
                {WEEKDAYS[d]}
              </text>
            ))}
            {cells.map((c) => (
              <rect
                key={c.date}
                x={LEFT + c.week * STEP}
                y={TOP + c.weekday * STEP}
                width={CELL}
                height={CELL}
                rx={2}
                fill={`var(--heat-${c.level})`}
                stroke={active?.date === c.date ? 'var(--text)' : 'none'}
                strokeWidth={active?.date === c.date ? 1.5 : 0}
              />
            ))}
          </svg>
          <Tooltip tip={tip} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span>
          {activeDays} active {activeDays === 1 ? 'day' : 'days'} · busiest day {max ? unit(max) : '—'}
        </span>
        <span className="flex items-center gap-1" aria-label="Colour scale: darker means more activity">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="inline-block h-[11px] w-[11px] rounded-[2px]" style={{ background: `var(--heat-${l})` }} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}

export function heatmapTable(values: ReadonlyMap<string, number>, end: string, unitLabel: string, weeks = 53) {
  const rows = heatCells(values, end, weeks)
    .filter((c) => c.value > 0)
    .reverse()
    .map((c) => [formatDay(c.date), c.value]);
  return <DataTable columns={['Day', unitLabel]} rows={rows} />;
}

// ---------------------------------------------------------------------------
// Horizontal bar list (ranked categories)
// ---------------------------------------------------------------------------

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Text shown at the end of the row; defaults to the value. */
  display?: string;
  /** Tooltip body. */
  detail?: string;
  href?: string;
}

export function BarList({ rows, max, emptyText = 'No data yet.' }: { rows: BarRow[]; max?: number; emptyText?: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  const top = max ?? Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => {
        const pct = top > 0 ? (r.value / top) * 100 : 0;
        const label = r.href ? (
          <a href={r.href} className="truncate text-text hover:underline">
            {r.label}
          </a>
        ) : (
          <span className="truncate text-text">{r.label}</span>
        );
        return (
          <li key={r.key} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm" title={r.detail}>
            {label}
            <div className="h-2" aria-hidden="true">
              <div
                className="h-2 rounded-r-[4px] bg-bar"
                style={{ width: r.value > 0 ? `max(${pct}%, 3px)` : 0 }}
              />
            </div>
            <span className="min-w-12 text-right text-xs tabular-nums text-muted">{r.display ?? r.value}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Column chart (one series over time)
// ---------------------------------------------------------------------------

export interface Column {
  key: string;
  /** Short axis label. */
  label: string;
  value: number;
  /** Tooltip title (full period name). */
  title: string;
  /** Tooltip body, e.g. "12 questions solved". */
  body: string;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * exp) return m * exp;
  return 10 * exp;
}

export function ColumnChart({
  columns,
  height = 160,
  label,
  format = (n: number) => String(n),
  integer = true,
}: {
  columns: Column[];
  height?: number;
  label: string;
  format?: (n: number) => string;
  /** Counts: ticks stay on whole numbers. */
  integer?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => setActive(null), [columns.length]);

  const axisW = 36;
  const bottom = 20;
  const plotW = Math.max(0, width - axisW);
  const plotH = height - bottom - 8;
  const step = columns.length ? plotW / columns.length : 0;
  const barW = Math.max(2, Math.min(24, step * 0.6));
  const top = integer ? Math.max(1, Math.ceil(niceMax(Math.max(...columns.map((c) => c.value), 0)))) : niceMax(Math.max(...columns.map((c) => c.value), 0));
  const ticks = !integer || Number.isInteger(top / 2) ? [0, top / 2, top] : [0, top];
  const y = (v: number) => 8 + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(columns.length / Math.max(1, Math.floor(plotW / 44))));
  const total = columns.reduce((s, c) => s + c.value, 0);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = active ?? columns.length - 1;
    setActive(Math.max(0, Math.min(columns.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1))));
  };

  const a = active !== null ? columns[active] : undefined;
  const tip: Tip | null = a ? { x: axisW + (active! + 0.5) * step, y: y(a.value), title: a.title, body: a.body } : null;

  return (
    <div
      ref={ref}
      className="relative rounded-md focus-visible:outline-2 focus-visible:outline-accent"
      tabIndex={0}
      role="group"
      aria-label={`${label}. ${columns.length} periods, ${format(total)} in total. Use the left and right arrow keys to read values, or Show table.`}
      onKeyDown={onKey}
      onFocus={() => {
        setFocused(true);
        setActive((v) => v ?? (columns.length ? columns.length - 1 : null));
      }}
      onBlur={() => {
        setFocused(false);
        setActive(null);
      }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.floor((e.clientX - r.left - axisW) / step);
            setActive(i >= 0 && i < columns.length ? i : null);
          }}
          onMouseLeave={() => !focused && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={axisW} x2={width} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={axisW - 6} y={y(t) + 3} textAnchor="end" className="fill-subtle text-[10px]">
                {format(t)}
              </text>
            </g>
          ))}
          {columns.map((c, i) => {
            const x = axisW + i * step + (step - barW) / 2;
            const h = (c.value / top) * plotH;
            const base = 8 + plotH;
            const r = Math.min(4, barW / 2, h);
            const d =
              h <= 0
                ? ''
                : `M${x},${base} V${base - h + r} Q${x},${base - h} ${x + r},${base - h} H${x + barW - r} Q${x + barW},${base - h} ${x + barW},${base - h + r} V${base} Z`;
            return (
              <g key={c.key}>
                {d && <path d={d} fill="var(--bar)" opacity={active === null || active === i ? 1 : 0.55} />}
                {i % labelEvery === 0 && (
                  <text x={axisW + (i + 0.5) * step} y={height - 5} textAnchor="middle" className="fill-subtle text-[10px]">
                    {c.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

export function columnTable(columns: Column[], valueLabel: string) {
  return <DataTable columns={['Period', valueLabel]} rows={[...columns].reverse().map((c) => [c.title, c.value])} />;
}

// ---------------------------------------------------------------------------
// Stat tile with an optional sub-line
// ---------------------------------------------------------------------------

export function StatTile({ label, value, sub, title }: { label: string; value: ReactNode; sub?: ReactNode; title?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3" title={title}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-text">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-subtle">{sub}</div>}
    </div>
  );
}
