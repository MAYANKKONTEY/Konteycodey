/**
 * Calendar heatmap geometry and colour levels, shared by the dashboard and
 * the static SVG in the portfolio README. Colours are a sunset ramp (amber →
 * burnt orange → desert brown in light, the reverse in dark) checked with the
 * dataviz ordinal checks: monotone OKLab lightness, visible steps (ΔL ≥ 0.11)
 * and the lowest step ≥ 2:1 against the card surface, in both themes.
 */
import { addDays, dayKey, parseDayKey } from './analytics';

export const HEAT_COLORS = {
  light: { empty: '#f5e6d3', levels: ['#ff9500', '#d46a00', '#a84300', '#583101'] },
  dark: { empty: '#33220f', levels: ['#8b4a00', '#d46a00', '#ffa200', '#ffdd00'] },
} as const;

/** 0 = none, 1–4 = share of the busiest day in quarters. */
export function level(value: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as 1 | 2 | 3 | 4;
}

export interface HeatCell {
  date: string;
  value: number;
  level: 0 | 1 | 2 | 3 | 4;
  week: number;
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
}

/** Cells for the `weeks` weeks ending with the week of `end` (Monday-start columns). */
export function heatCells(values: ReadonlyMap<string, number>, end: string, weeks = 53): HeatCell[] {
  const endDate = parseDayKey(end);
  const endDow = (endDate.getDay() + 6) % 7;
  const start = addDays(end, -(endDow + (weeks - 1) * 7));
  let max = 0;
  for (let i = 0; i <= (weeks - 1) * 7 + endDow; i++) max = Math.max(max, values.get(addDays(start, i)) ?? 0);
  const cells: HeatCell[] = [];
  for (let i = 0; i <= (weeks - 1) * 7 + endDow; i++) {
    const date = addDays(start, i);
    const value = values.get(date) ?? 0;
    cells.push({ date, value, level: level(value, max), week: Math.floor(i / 7), weekday: i % 7 });
  }
  return cells;
}

export const todayKey = () => dayKey(new Date());
