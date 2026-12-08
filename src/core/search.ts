/**
 * In-memory search, filtering and sorting for the question library.
 *
 * Personal libraries are expected to stay in the low thousands of records,
 * where a full scan is well under a frame. Revisit (e.g. a token index in
 * IndexedDB) if a library grows past ~20k questions.
 */
import { NOTE_FIELDS, type Question } from './model';
import { PLATFORM_NAMES } from '../platforms/registry';
import { languageName, subjectName, type NormalizedDifficulty, type SubmissionStatus } from './taxonomy';
import { normalizeTitle } from './identity';
import { dayKey } from './analytics';

export interface QuestionFilters {
  platformId?: string;
  subject?: string;
  topic?: string;
  difficulty?: NormalizedDifficulty;
  language?: string;
  status?: SubmissionStatus;
  syncState?: Question['sync']['state'];
  /** Which date `from`/`to` apply to. Defaults to `saved`. */
  dateField?: DateField;
  /** First local day included (YYYY-MM-DD). */
  from?: string;
  /** Last local day included (YYYY-MM-DD). */
  to?: string;
}

export const DATE_FIELDS = ['saved', 'solved', 'updated'] as const;
export type DateField = (typeof DATE_FIELDS)[number];
export const DATE_FIELD_LABELS: Record<DateField, string> = { saved: 'Saved', solved: 'Solved', updated: 'Updated' };

/** The date a range filter looks at. Questions without a solve date never match a solved-date range. */
function dateOf(q: Question, field: DateField): string | null {
  return field === 'solved' ? q.solvedAt : field === 'updated' ? q.updatedAt : q.createdAt;
}

export const SORT_KEYS = ['relevance', 'updated', 'created', 'solved', 'title', 'difficulty', 'time'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface SearchOptions {
  query?: string;
  filters?: QuestionFilters;
  sort?: SortKey;
  direction?: 'asc' | 'desc';
}

const DIFFICULTY_ORDER: Record<NormalizedDifficulty, number> = { easy: 0, medium: 1, hard: 2, custom: 3, unknown: 4 };

function tokens(query: string): string[] {
  return normalizeTitle(query).split(' ').filter(Boolean);
}

interface Fields {
  title: string;
  id: string;
  tags: string;
  rest: string;
}

function searchableFields(q: Question): Fields {
  return {
    title: normalizeTitle(q.title),
    id: (q.platformQuestionId ?? '').toLowerCase(),
    tags: normalizeTitle(
      [...q.topics, q.subtopic ?? '', subjectName(q.subject), q.subject, ...q.companyTags, ...(q.concepts ?? [])].join(' '),
    ),
    rest: normalizeTitle(
      [
        PLATFORM_NAMES[q.platformId],
        q.platformLabel ?? '',
        ...q.languages.map(languageName),
        q.platformDifficulty ?? '',
        ...NOTE_FIELDS.map((f) => q.notes[f] ?? ''),
        q.assignment?.title ?? '',
        q.assignment?.part ?? '',
        q.description ?? '',
      ].join(' '),
    ),
  };
}

/**
 * Scores one question against query tokens. Every token must match
 * somewhere (AND semantics); returns 0 when any token is missing.
 */
export function scoreQuestion(q: Question, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 1;
  const f = searchableFields(q);
  const titleWords = f.title.split(' ');
  let score = 0;
  for (const t of queryTokens) {
    if (f.id === t) score += 12;
    else if (titleWords.includes(t)) score += 10;
    else if (titleWords.some((w) => w.startsWith(t))) score += 7;
    else if (f.title.includes(t)) score += 5;
    else if (f.tags.includes(t)) score += 4;
    else if (f.id.includes(t)) score += 3;
    else if (f.rest.includes(t)) score += 1;
    else return 0;
  }
  if (f.title === queryTokens.join(' ')) score += 20;
  return score;
}

export function matchesFilters(q: Question, filters: QuestionFilters = {}): boolean {
  if (filters.platformId && q.platformId !== filters.platformId) return false;
  if (filters.subject && q.subject !== filters.subject) return false;
  if (filters.topic && !q.topics.includes(filters.topic)) return false;
  if (filters.difficulty && q.difficulty !== filters.difficulty) return false;
  if (filters.language && !q.languages.includes(filters.language)) return false;
  if (filters.status && q.status !== filters.status) return false;
  if (filters.syncState && q.sync.state !== filters.syncState) return false;
  if (filters.from || filters.to) {
    const iso = dateOf(q, filters.dateField ?? 'saved');
    if (!iso) return false;
    const day = dayKey(iso);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
  }
  return true;
}

function compare(a: Question, b: Question, sort: Exclude<SortKey, 'relevance'>): number {
  switch (sort) {
    case 'title':
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    case 'difficulty':
      return DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty];
    case 'created':
      return a.createdAt.localeCompare(b.createdAt);
    case 'updated':
      return a.updatedAt.localeCompare(b.updatedAt);
    case 'solved':
      // Unknown solve dates sort last regardless of direction handled by caller.
      return (a.solvedAt ?? '').localeCompare(b.solvedAt ?? '');
    case 'time':
      return (a.activeSeconds ?? -1) - (b.activeSeconds ?? -1);
  }
}

/** Returns matching questions in display order. Pure: does not mutate input. */
export function searchQuestions(all: readonly Question[], opts: SearchOptions = {}): Question[] {
  const qTokens = tokens(opts.query ?? '');
  const scored: Array<{ q: Question; score: number }> = [];
  for (const q of all) {
    if (!matchesFilters(q, opts.filters)) continue;
    const score = scoreQuestion(q, qTokens);
    if (score > 0) scored.push({ q, score });
  }
  const sort = opts.sort ?? (qTokens.length ? 'relevance' : 'updated');
  const dir = opts.direction ?? (sort === 'title' || sort === 'difficulty' ? 'asc' : 'desc');
  const sign = dir === 'asc' ? 1 : -1;
  scored.sort((x, y) => {
    if (sort === 'relevance') return y.score - x.score || y.q.updatedAt.localeCompare(x.q.updatedAt);
    if (sort === 'solved') {
      // Keep questions without a solve date at the end in both directions.
      if (!x.q.solvedAt !== !y.q.solvedAt) return x.q.solvedAt ? -1 : 1;
    }
    return sign * compare(x.q, y.q, sort) || y.q.updatedAt.localeCompare(x.q.updatedAt);
  });
  return scored.map((s) => s.q);
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): { items: T[]; page: number; pageCount: number } {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const p = Math.min(Math.max(1, page), pageCount);
  return { items: items.slice((p - 1) * pageSize, p * pageSize), page: p, pageCount };
}
