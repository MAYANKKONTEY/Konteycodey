/**
 * Analytics engine (PRD §9, formulas in docs/03-data-model.md). Pure
 * functions over plain records, shared by the dashboard and the files
 * konteyCodey writes to GitHub, so both always agree.
 *
 * Dates are grouped by the browser's local calendar day. Time is the
 * tracker's estimate (or the user's own entry) and is labelled as such.
 */
import type { ActivitySession, Attempt, GithubCommit, Question, QuestionEvent, Review } from './model';
import { NOTE_FIELDS } from './vocab';
import { PLATFORM_NAMES } from '../platforms/registry';
import { DIFFICULTY_LABELS, languageName, subjectName } from './taxonomy';

export interface AnalyticsInput {
  questions: readonly Question[];
  attempts: readonly Attempt[];
  sessions: readonly ActivitySession[];
  events: readonly QuestionEvent[];
  reviews: readonly Review[];
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day of an ISO timestamp, as YYYY-MM-DD. */
export function dayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Monday of the ISO week containing the day. */
export function weekStart(key: string): string {
  const d = parseDayKey(key);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return dayKey(d);
}

export const monthKey = (key: string) => key.slice(0, 7);

// ---------------------------------------------------------------------------
// Daily activity (internal learning activity: source C)
// ---------------------------------------------------------------------------

export interface DayActivity {
  date: string;
  /** Questions saved by hand or from a page that day (imports are not counted as saves). */
  saved: number;
  /** Questions whose first accepted solution is dated that day. */
  solved: number;
  /** Recorded submissions (accepted or not). */
  attempts: number;
  /** Tracked active seconds (estimate). */
  activeSeconds: number;
  /** Distinct question pages with a tracker session. */
  opened: number;
  notesUpdated: number;
  reviews: number;
}

const emptyDay = (date: string): DayActivity => ({
  date,
  saved: 0,
  solved: 0,
  attempts: 0,
  activeSeconds: 0,
  opened: 0,
  notesUpdated: 0,
  reviews: 0,
});

export function dailyActivity(input: AnalyticsInput): Map<string, DayActivity> {
  const days = new Map<string, DayActivity>();
  const day = (iso: string) => {
    const k = dayKey(iso);
    let d = days.get(k);
    if (!d) days.set(k, (d = emptyDay(k)));
    return d;
  };
  for (const e of input.events) {
    if (e.via === 'import') continue;
    if (e.kind === 'created') day(e.at).saved++;
    else if (e.kind === 'notes_updated') day(e.at).notesUpdated++;
  }
  for (const q of input.questions) if (q.status === 'accepted' && q.solvedAt) day(q.solvedAt).solved++;
  for (const a of input.attempts) day(a.submittedAt ?? a.createdAt).attempts++;
  const opened = new Map<string, Set<string>>();
  for (const s of input.sessions) {
    const d = day(s.startedAt);
    d.activeSeconds += s.activeSeconds;
    let set = opened.get(d.date);
    if (!set) opened.set(d.date, (set = new Set()));
    set.add(s.pageKey);
  }
  for (const [k, set] of opened) days.get(k)!.opened = set.size;
  for (const r of input.reviews) day(r.reviewedAt).reviews++;
  return days;
}

export const isActiveDay = (d: DayActivity | undefined) =>
  !!d && d.saved + d.solved + d.attempts + d.activeSeconds + d.notesUpdated + d.reviews > 0;

/** Consecutive-day streaks. Today without activity does not break the streak until it ends. */
export function streaks(activeDays: ReadonlySet<string>, today: string): { current: number; longest: number } {
  let current = 0;
  let cursor = activeDays.has(today) ? today : addDays(today, -1);
  while (activeDays.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  let longest = 0;
  for (const d of activeDays) {
    if (activeDays.has(addDays(d, -1))) continue; // not a run start
    let len = 0;
    let c = d;
    while (activeDays.has(c)) {
      len++;
      c = addDays(c, 1);
    }
    longest = Math.max(longest, len);
  }
  return { current, longest };
}

/** Sums days into weeks (Monday start) or months. */
export function rollup(days: Iterable<DayActivity>, by: 'week' | 'month'): DayActivity[] {
  const out = new Map<string, DayActivity>();
  for (const d of days) {
    const k = by === 'week' ? weekStart(d.date) : monthKey(d.date);
    const acc = out.get(k) ?? emptyDay(k);
    acc.saved += d.saved;
    acc.solved += d.solved;
    acc.attempts += d.attempts;
    acc.activeSeconds += d.activeSeconds;
    acc.opened += d.opened;
    acc.notesUpdated += d.notesUpdated;
    acc.reviews += d.reviews;
    out.set(k, acc);
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Totals and breakdowns
// ---------------------------------------------------------------------------

export interface Totals {
  questions: number;
  solved: number;
  attempted: number;
  /** solved ÷ questions with a known status; null when nothing is known. */
  successRate: number | null;
  totalActiveSeconds: number;
  /** Mean of known per-question times; null when none is known. */
  avgActiveSeconds: number | null;
  attempts: number;
  languages: number;
  platforms: number;
  withNotes: number;
}

export const hasNotes = (q: Question) => NOTE_FIELDS.some((f) => (q.notes[f] ?? '').trim() !== '');

export function totals(input: Pick<AnalyticsInput, 'questions' | 'attempts'>): Totals {
  const qs = input.questions;
  const known = qs.filter((q) => q.status !== 'unknown');
  const solved = qs.filter((q) => q.status === 'accepted').length;
  const timed = qs.filter((q) => q.activeSeconds !== null);
  const total = timed.reduce((n, q) => n + (q.activeSeconds ?? 0), 0);
  return {
    questions: qs.length,
    solved,
    attempted: qs.length - solved,
    successRate: known.length ? (solved / known.length) * 100 : null,
    totalActiveSeconds: total,
    avgActiveSeconds: timed.length ? total / timed.length : null,
    attempts: input.attempts.length,
    languages: new Set(qs.flatMap((q) => q.languages)).size,
    platforms: new Set(qs.map((q) => q.platformId)).size,
    withNotes: qs.filter(hasNotes).length,
  };
}

export const DIMENSIONS = ['platform', 'subject', 'topic', 'language', 'difficulty'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export interface BreakdownRow {
  key: string;
  label: string;
  questions: number;
  solved: number;
  successRate: number | null;
  activeSeconds: number;
  avgActiveSeconds: number | null;
  /** Recorded attempts per question (only questions with attempts recorded). */
  avgAttempts: number | null;
  lastActivity: string | null;
}

/** The groups a question falls under for one dimension. */
export function keysOf(q: Question, dim: Dimension): string[] {
  switch (dim) {
    case 'platform':
      return [q.platformId === 'other' && q.platformLabel ? `other:${q.platformLabel}` : q.platformId];
    case 'subject':
      return [q.subject];
    case 'topic':
      return q.topics.length ? q.topics : ['(no topic)'];
    case 'language':
      return q.languages.length ? q.languages : ['(no code saved)'];
    case 'difficulty':
      return [q.difficulty];
  }
}

export function labelFor(dim: Dimension, key: string): string {
  switch (dim) {
    case 'platform':
      return key.startsWith('other:') ? key.slice(6) : (PLATFORM_NAMES[key as keyof typeof PLATFORM_NAMES] ?? key);
    case 'subject':
      return subjectName(key);
    case 'language':
      return key.startsWith('(') ? key : languageName(key);
    case 'difficulty':
      return DIFFICULTY_LABELS[key as keyof typeof DIFFICULTY_LABELS] ?? key;
    default:
      return key;
  }
}

export function breakdown(input: Pick<AnalyticsInput, 'questions' | 'attempts'>, dim: Dimension): BreakdownRow[] {
  const attemptsByQ = new Map<string, number>();
  for (const a of input.attempts) attemptsByQ.set(a.questionId, (attemptsByQ.get(a.questionId) ?? 0) + 1);
  const rows = new Map<string, { qs: Question[] }>();
  for (const q of input.questions) {
    for (const k of keysOf(q, dim)) {
      const r = rows.get(k) ?? { qs: [] };
      r.qs.push(q);
      rows.set(k, r);
    }
  }
  return [...rows.entries()]
    .map(([key, { qs }]) => {
      const t = totals({ questions: qs, attempts: [] });
      const withAttempts = qs.map((q) => attemptsByQ.get(q.id) ?? q.attemptCount).filter((n): n is number => n !== null && n !== undefined && n > 0);
      const last = qs.map((q) => q.updatedAt).sort().pop() ?? null;
      return {
        key,
        label: labelFor(dim, key),
        questions: qs.length,
        solved: t.solved,
        successRate: t.successRate,
        activeSeconds: t.totalActiveSeconds,
        avgActiveSeconds: t.avgActiveSeconds,
        avgAttempts: withAttempts.length ? withAttempts.reduce((a, b) => a + b, 0) / withAttempts.length : null,
        lastActivity: last,
      };
    })
    .sort((a, b) => b.questions - a.questions || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------
// Drill-down: one platform, subject, topic, language or difficulty
// ---------------------------------------------------------------------------

/**
 * The part of the library that belongs to one group. Attempts, events and
 * reviews follow their question; tracker sessions count only when they are
 * linked to a saved question in the group.
 */
export function sliceFor(input: AnalyticsInput, dim: Dimension, key: string): AnalyticsInput {
  const questions = input.questions.filter((q) => keysOf(q, dim).includes(key));
  const ids = new Set(questions.map((q) => q.id));
  return {
    questions,
    attempts: input.attempts.filter((a) => ids.has(a.questionId)),
    sessions: input.sessions.filter((s) => s.questionId !== null && ids.has(s.questionId)),
    events: input.events.filter((e) => ids.has(e.questionId)),
    reviews: input.reviews.filter((r) => ids.has(r.questionId)),
  };
}

/** The last `count` calendar months ending with the month of `today`, oldest first, as YYYY-MM. */
export function lastMonths(today: string, count: number): string[] {
  const d = parseDayKey(today);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${m.getFullYear()}-${pad(m.getMonth() + 1)}`);
  }
  return out;
}

/** Monthly totals for the last `count` months, zero-filled. */
export function monthlyProgress(input: AnalyticsInput, today: string, count = 12): DayActivity[] {
  const byMonth = new Map(rollup(dailyActivity(input).values(), 'month').map((d) => [d.date, d]));
  return lastMonths(today, count).map((k) => byMonth.get(k) ?? emptyDay(k));
}

export interface StatusCount {
  status: Question['status'];
  count: number;
}

/** Questions per recorded outcome, most common first. Unknown stays unknown. */
export function statusCounts(questions: readonly Question[]): StatusCount[] {
  const m = new Map<Question['status'], number>();
  for (const q of questions) m.set(q.status, (m.get(q.status) ?? 0) + 1);
  return [...m].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count);
}

export interface PractisedTopics {
  most: BreakdownRow[];
  /** Topics with the least practice. Empty when there are too few topics to say. */
  least: BreakdownRow[];
}

/**
 * Most and least practised topics. Practice is measured by questions, then
 * tracked time. "(no topic)" is left out: it is a gap, not a topic.
 */
export function practisedTopics(input: Pick<AnalyticsInput, 'questions' | 'attempts'>, n = 5): PractisedTopics {
  const rows = breakdown(input, 'topic')
    .filter((r) => r.key !== '(no topic)')
    .sort((a, b) => b.questions - a.questions || b.activeSeconds - a.activeSeconds || a.label.localeCompare(b.label));
  if (rows.length === 0) return { most: [], least: [] };
  const most = rows.slice(0, n);
  const rest = rows.slice(most.length);
  return { most, least: rest.slice(-n).reverse() };
}

/** Accepted submissions among recorded attempts (a question accepted twice counts twice). */
export const acceptedSubmissions = (attempts: readonly Attempt[]) => attempts.filter((a) => a.status === 'accepted').length;

// ---------------------------------------------------------------------------
// Time to first successful solution (PRD §4.1), derived from records
// ---------------------------------------------------------------------------

export interface FirstSolve {
  /** When work on the question first shows in the records. */
  startedAt: string;
  /** First accepted submission (or the recorded solve date). */
  solvedAt: string;
  /** Wall-clock time between the two. */
  elapsedSeconds: number;
  /** Tracked active time before the solve; null when no tracker session is linked. */
  activeSeconds: number | null;
  /** Recorded attempts up to and including the first accepted one; null when none were recorded. */
  attempts: number | null;
}

/**
 * Derives the time to the first accepted solution from what was recorded:
 * tracker sessions, attempts, the attempted date, and the save date when it
 * came before the solve. Returns null when the question is not solved or
 * nothing shows work before the solve (for example a question saved as
 * already solved). An estimate, labelled "derived" wherever it is shown.
 */
export function timeToFirstSolve(
  q: Pick<Question, 'id' | 'status' | 'solvedAt' | 'attemptedAt' | 'createdAt'>,
  attempts: readonly Attempt[],
  sessions: readonly ActivitySession[],
): FirstSolve | null {
  const mine = attempts.filter((a) => a.questionId === q.id);
  const at = (a: Attempt) => a.submittedAt ?? a.createdAt;
  const firstAccepted = mine
    .filter((a) => a.status === 'accepted')
    .map(at)
    .sort()[0];
  const solvedAt = firstAccepted ?? (q.status === 'accepted' ? q.solvedAt : null);
  if (!solvedAt) return null;
  const solveMs = Date.parse(solvedAt);
  const linked = sessions.filter((s) => s.questionId === q.id && Date.parse(s.startedAt) < solveMs);
  const evidence = [
    ...linked.map((s) => s.startedAt),
    ...mine.map(at),
    q.attemptedAt,
    q.createdAt,
  ].filter((t): t is string => !!t && Date.parse(t) < solveMs);
  const startedAt = evidence.sort()[0];
  if (!startedAt) return null;
  const upTo = mine.filter((a) => Date.parse(at(a)) <= solveMs);
  return {
    startedAt,
    solvedAt,
    elapsedSeconds: Math.round((solveMs - Date.parse(startedAt)) / 1000),
    activeSeconds: linked.length ? linked.reduce((n, s) => n + s.activeSeconds, 0) : null,
    attempts: mine.length ? upTo.length : null,
  };
}

// ---------------------------------------------------------------------------
// GitHub commit log (source B)
// ---------------------------------------------------------------------------

export interface CommitStats {
  total: number;
  byKind: Record<string, number>;
  filesAdded: number;
  filesModified: number;
  filesRemoved: number;
  questionsDocumented: number;
  solutionFilesUploaded: number;
  notCounting: number;
  daily: Map<string, number>;
  last: GithubCommit | null;
}

export function commitStats(commits: readonly GithubCommit[]): CommitStats {
  const byKind: Record<string, number> = {};
  const daily = new Map<string, number>();
  const qs = new Set<string>();
  let added = 0;
  let modified = 0;
  let removed = 0;
  let solutions = 0;
  let notCounting = 0;
  for (const c of commits) {
    byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
    const k = dayKey(c.committedAt);
    daily.set(k, (daily.get(k) ?? 0) + 1);
    c.questionIds.forEach((id) => qs.add(id));
    added += c.filesAdded.length;
    modified += c.filesModified.length;
    removed += c.filesRemoved.length;
    solutions += c.filesAdded.filter((f) => f.includes('/solutions/')).length;
    if (!c.onDefaultBranch || c.linkedToAccount === false) notCounting++;
  }
  const last = [...commits].sort((a, b) => b.committedAt.localeCompare(a.committedAt))[0] ?? null;
  return {
    total: commits.length,
    byKind,
    filesAdded: added,
    filesModified: modified,
    filesRemoved: removed,
    questionsDocumented: qs.size,
    solutionFilesUploaded: solutions,
    notCounting,
    daily,
    last,
  };
}

// ---------------------------------------------------------------------------
// Weekly report (PRD §10 feature 6)
// ---------------------------------------------------------------------------

export interface WeekSummary {
  start: string;
  end: string;
  saved: number;
  solved: number;
  attempts: number;
  activeSeconds: number;
  activeDays: number;
  reviews: number;
}

export function weekSummary(days: Map<string, DayActivity>, start: string): WeekSummary {
  const s: WeekSummary = { start, end: addDays(start, 6), saved: 0, solved: 0, attempts: 0, activeSeconds: 0, activeDays: 0, reviews: 0 };
  for (let i = 0; i < 7; i++) {
    const d = days.get(addDays(start, i));
    if (!d) continue;
    s.saved += d.saved;
    s.solved += d.solved;
    s.attempts += d.attempts;
    s.activeSeconds += d.activeSeconds;
    s.reviews += d.reviews;
    if (isActiveDay(d)) s.activeDays++;
  }
  return s;
}

/**
 * Distinct questions worked on per day: saved, solved, attempted, reviewed,
 * notes edited, or opened with the tracker running. One question counts
 * once per day however many things happened to it.
 */
export function practisedByDay(input: AnalyticsInput): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  const add = (iso: string | null | undefined, key: string) => {
    if (!iso) return;
    const d = dayKey(iso);
    let s = sets.get(d);
    if (!s) sets.set(d, (s = new Set()));
    s.add(key);
  };
  const keyOf = new Map(input.questions.map((q) => [q.id, q.dedupeKey]));
  for (const e of input.events) if (e.via !== 'import' && e.kind !== 'attempt_recorded') add(e.at, keyOf.get(e.questionId) ?? e.questionId);
  for (const q of input.questions) if (q.status === 'accepted') add(q.solvedAt, q.dedupeKey);
  for (const a of input.attempts) add(a.submittedAt ?? a.createdAt, keyOf.get(a.questionId) ?? a.questionId);
  for (const r of input.reviews) add(r.reviewedAt, keyOf.get(r.questionId) ?? r.questionId);
  for (const s of input.sessions) add(s.startedAt, (s.questionId && keyOf.get(s.questionId)) || s.pageKey);
  return new Map([...sets].map(([d, s]) => [d, s.size]));
}
