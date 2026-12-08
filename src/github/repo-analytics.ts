/**
 * Files outside question folders (docs/04-github.md §1): Analytics/*.json,
 * the activity heatmaps and the portfolio README (PRD §11). Generated from
 * the same analytics engine as the dashboard. Learning notes never appear
 * here; only titles, links and counts.
 */
import {
  breakdown,
  dailyActivity,
  dayKey,
  practisedByDay,
  rollup,
  streaks,
  totals,
  type AnalyticsInput,
  type DayActivity,
} from '../core/analytics';
import { formatDuration } from '../core/format';
import { HEAT_COLORS, heatCells } from '../core/heatmap';
import { strongTopics } from '../core/insights';
import { PLATFORM_NAMES } from '../platforms/registry';
import { DIFFICULTY_LABELS, languageName } from '../core/taxonomy';
import { json } from './render';
import { README_MARKER } from './engine';

export interface PortfolioOptions {
  /** Owner's display name for the README heading. */
  name: string;
  /** Repository folder of each question (from the sync index), for links. */
  paths: ReadonlyMap<string, string>;
  /** Base folder of the record inside the repository ('' = root). */
  baseFolder: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayRow(d: DayActivity) {
  return {
    date: d.date,
    questionsSaved: d.saved,
    questionsSolved: d.solved,
    attempts: d.attempts,
    activeMinutes: Math.round(d.activeSeconds / 60),
    questionPagesOpened: d.opened,
    notesUpdated: d.notesUpdated,
    reviews: d.reviews,
  };
}

/** Static heatmap SVG (light or dark), last 53 weeks of distinct questions practised per day. */
export function heatmapSvg(values: ReadonlyMap<string, number>, today: string, theme: 'light' | 'dark'): string {
  const cells = heatCells(values, today);
  const colors = HEAT_COLORS[theme];
  const ink = theme === 'light' ? '#62626e' : '#9a9ba7';
  const size = 10;
  const gap = 2;
  const left = 30;
  const top = 18;
  const weeks = (cells[cells.length - 1]?.week ?? 0) + 1;
  const width = left + weeks * (size + gap) + 4;
  const height = top + 7 * (size + gap) + 26;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="t">`,
    `<title id="t">Questions practised per day over the last year (konteyCodey)</title>`,
    `<style>text{font:10px system-ui,-apple-system,'Segoe UI',sans-serif;fill:${ink}}</style>`,
  );
  let lastMonth = -1;
  for (const c of cells) {
    if (c.weekday !== 0) continue;
    const m = Number(c.date.slice(5, 7)) - 1;
    if (m !== lastMonth && Number(c.date.slice(8, 10)) <= 7) {
      out.push(`<text x="${left + c.week * (size + gap)}" y="11">${MONTHS[m]}</text>`);
      lastMonth = m;
    }
  }
  ['Mon', '', 'Wed', '', 'Fri', '', ''].forEach((label, i) => {
    if (label) out.push(`<text x="0" y="${top + i * (size + gap) + 9}">${label}</text>`);
  });
  for (const c of cells) {
    const fill = c.level === 0 ? colors.empty : colors.levels[c.level - 1];
    out.push(
      `<rect x="${left + c.week * (size + gap)}" y="${top + c.weekday * (size + gap)}" width="${size}" height="${size}" rx="2" fill="${fill}"><title>${esc(`${c.date}: ${c.value} question${c.value === 1 ? '' : 's'}`)}</title></rect>`,
    );
  }
  const ly = top + 7 * (size + gap) + 10;
  const lx = width - 5 * (size + gap) - 60;
  out.push(`<text x="${lx - 30}" y="${ly + 9}">Less</text>`);
  [colors.empty, ...colors.levels].forEach((fill, i) => {
    out.push(`<rect x="${lx + i * (size + gap)}" y="${ly}" width="${size}" height="${size}" rx="2" fill="${fill}"/>`);
  });
  out.push(`<text x="${lx + 5 * (size + gap) + 4}" y="${ly + 9}">More</text>`);
  out.push('</svg>');
  return out.join('\n') + '\n';
}

function relLink(base: string, path: string): string {
  const rel = base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path;
  return rel.split('/').map(encodeURIComponent).join('/');
}

export function portfolioReadme(input: AnalyticsInput, opts: PortfolioOptions, now: Date): string {
  const t = totals(input);
  const days = dailyActivity(input);
  const practised = practisedByDay(input);
  const active = new Set([...practised.keys()]);
  const today = dayKey(now);
  const st = streaks(active, today);
  const solved = input.questions.filter((q) => q.status === 'accepted');
  const lines: string[] = [
    README_MARKER,
    `# ${opts.name}'s coding practice`,
    '',
    'Every question below was recorded by [konteyCodey](https://github.com/MAYANKKONTEY/Konteycodey) as I practised: solutions, attempts and progress, committed as I go.',
    '',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="Analytics/heatmap-dark.svg">',
    '  <img alt="Heatmap of questions practised per day over the last year" src="Analytics/heatmap-light.svg">',
    '</picture>',
    '',
    '| Questions | Solved | Success rate | Languages | Tracked time | Current streak | Longest streak |',
    '|---:|---:|---:|---:|---:|---:|---:|',
    `| ${t.questions} | ${t.solved} | ${t.successRate === null ? '—' : `${Math.round(t.successRate)}%`} | ${t.languages} | ${formatDuration(t.totalActiveSeconds)} | ${st.current} day${st.current === 1 ? '' : 's'} | ${st.longest} day${st.longest === 1 ? '' : 's'} |`,
    '',
    '_Tracked time is an estimate of active time on question pages. Streaks count days with at least one question practised._',
    '',
  ];
  const table = (title: string, rows: ReturnType<typeof breakdown>) => {
    if (!rows.length) return;
    lines.push(`## ${title}`, '', '| | Questions | Solved |', '|---|---:|---:|');
    for (const r of rows.slice(0, 10)) lines.push(`| ${r.label.replace(/\|/g, '\\|')} | ${r.questions} | ${r.solved} |`);
    lines.push('');
  };
  table('Platforms', breakdown(input, 'platform'));
  table('Subjects', breakdown(input, 'subject'));
  table('Languages', breakdown(input, 'language').filter((r) => !r.key.startsWith('(')));
  table('Difficulty', breakdown(input, 'difficulty'));
  const strong = strongTopics(input.questions, input.attempts).slice(0, 5);
  if (strong.length) {
    lines.push('## Strongest topics', '');
    for (const s of strong) lines.push(`- **${s.topic}**: ${s.reason}`);
    lines.push('');
  }
  const recent = [...solved].sort((a, b) => (b.solvedAt ?? '').localeCompare(a.solvedAt ?? '')).slice(0, 15);
  if (recent.length) {
    lines.push('## Recently solved', '', '| Question | Platform | Difficulty | Languages | Solved |', '|---|---|---|---|---|');
    for (const q of recent) {
      const path = opts.paths.get(q.id);
      const title = q.title.replace(/[|[\]]/g, ' ');
      const name = path ? `[${title}](${relLink(opts.baseFolder, path)})` : title;
      const platform = q.platformId === 'other' ? (q.platformLabel ?? 'Other') : PLATFORM_NAMES[q.platformId];
      const diff = q.difficulty === 'custom' ? (q.platformDifficulty ?? 'Custom') : DIFFICULTY_LABELS[q.difficulty];
      lines.push(`| ${name} | ${platform} | ${diff} | ${q.languages.map(languageName).join(', ') || '—'} | ${q.solvedAt ? dayKey(q.solvedAt) : '—'} |`);
    }
    lines.push('');
  }
  const monthly = rollup(days.values(), 'month').slice(-6).reverse();
  if (monthly.length) {
    lines.push('## Monthly progress', '', '| Month | Solved | Attempts | Tracked time |', '|---|---:|---:|---:|');
    for (const m of monthly) lines.push(`| ${m.date} | ${m.solved} | ${m.attempts} | ${formatDuration(m.activeSeconds)} |`);
    lines.push('');
  }
  lines.push('<sub>Generated by konteyCodey from my local practice log. Detailed numbers: [Analytics/](Analytics/).</sub>', '');
  return lines.join('\n');
}

/** All generated repository files, relative to the record's base folder. */
export function repoAnalyticsFiles(input: AnalyticsInput, opts: PortfolioOptions, now: Date): Map<string, string> {
  const files = new Map<string, string>();
  const days = dailyActivity(input);
  const today = dayKey(now);
  const byMonth = new Map<string, DayActivity[]>();
  for (const d of [...days.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = d.date.slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), d]);
  }
  for (const [month, rows] of byMonth) {
    const [y, m] = month.split('-');
    files.set(`Analytics/activity/${y}/${m}.json`, json({ month, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, days: rows.map(dayRow) }));
  }
  files.set('Analytics/weekly.json', json({ weekStartsOn: 'Monday', weeks: rollup(days.values(), 'week').slice(-52).map(dayRow).map(({ date, ...r }) => ({ week: date, ...r })) }));
  files.set('Analytics/monthly-progress.json', json({ months: rollup(days.values(), 'month').map(dayRow).map(({ date, ...r }) => ({ month: date, ...r })) }));
  const stats = (dim: Parameters<typeof breakdown>[1]) =>
    json(
      breakdown(input, dim).map((r) => ({
        key: r.key,
        label: r.label,
        questions: r.questions,
        solved: r.solved,
        successRate: r.successRate === null ? null : Math.round(r.successRate * 10) / 10,
        activeMinutes: Math.round(r.activeSeconds / 60),
      })),
    );
  files.set('Analytics/platform-stats.json', stats('platform'));
  files.set('Analytics/subject-stats.json', stats('subject'));
  files.set('Analytics/topic-stats.json', stats('topic'));
  files.set('Analytics/language-stats.json', stats('language'));
  files.set('Analytics/difficulty-stats.json', stats('difficulty'));
  const practised = practisedByDay(input);
  files.set('Analytics/heatmap-light.svg', heatmapSvg(practised, today, 'light'));
  files.set('Analytics/heatmap-dark.svg', heatmapSvg(practised, today, 'dark'));
  files.set('README.md', portfolioReadme(input, opts, now));
  return files;
}

