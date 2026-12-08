/**
 * Repository paths for learning records (docs/04-github.md §2):
 * `<Platform>/<Subject>/<Primary topic>/<Difficulty>/<Question folder>/`
 * Pure and deterministic: the same question always maps to the same path
 * unless its classification changes.
 */
import type { Question } from '../core/model';

const RESERVED = new Set(['con', 'prn', 'aux', 'nul', ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`), ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`)]);

/** ASCII-safe path segment: letters and digits kept, everything else → '-'. */
export function slugSegment(input: string | null | undefined, max = 80): string {
  if (!input) return '';
  let s = input
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[+]{2}/g, 'pp') // C++ → Cpp
    .replace(/#/g, 'sharp') // C# → Csharp
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > max) s = s.slice(0, max).replace(/-+$/, '');
  if (RESERVED.has(s.toLowerCase())) s = `${s}-`;
  return s;
}

const PLATFORM_FOLDERS: Record<string, string> = {
  nextwave: 'NextWave',
  leetcode: 'LeetCode',
  hackerrank: 'HackerRank',
  codechef: 'CodeChef',
  codeforces: 'Codeforces',
};

const SUBJECT_FOLDERS: Record<string, string> = {
  dsa: 'DSA',
  programming: 'Programming',
  web: 'Web-Development',
  backend: 'Backend',
  dbms: 'DBMS',
  'ai-ml': 'AI-ML',
  math: 'Mathematics',
  cp: 'Competitive-Programming',
  other: 'Other',
};

export function platformFolder(q: Pick<Question, 'platformId' | 'platformLabel'>): string {
  if (q.platformId !== 'other') return PLATFORM_FOLDERS[q.platformId] ?? slugSegment(q.platformId);
  const label = slugSegment(q.platformLabel, 40);
  return label ? `Other/${label}` : 'Other/Unlabelled';
}

export function subjectFolder(subject: string): string {
  return SUBJECT_FOLDERS[subject] ?? (slugSegment(subject, 40) || 'Other');
}

export function topicFolder(topics: readonly string[]): string {
  return slugSegment(topics[0], 40) || 'General';
}

export function difficultyFolder(q: Pick<Question, 'difficulty' | 'platformDifficulty'>): string {
  switch (q.difficulty) {
    case 'easy':
      return 'Easy';
    case 'medium':
      return 'Medium';
    case 'hard':
      return 'Hard';
    case 'custom':
      return slugSegment(q.platformDifficulty, 20) || 'Custom';
    default:
      return 'Unknown';
  }
}

export function questionFolder(q: Pick<Question, 'id' | 'title' | 'platformQuestionId'>): string {
  return slugSegment(q.title) || slugSegment(q.platformQuestionId) || `question-${q.id.slice(0, 8)}`;
}

/** Joins a configured base folder (may be empty) with a relative path. */
export function withBase(base: string, rel: string): string {
  const b = base.replace(/^\/+|\/+$/g, '');
  return b ? `${b}/${rel}` : rel;
}

/** Normalizes a user-entered base folder: safe segments only, no `..`. */
export function normalizeBaseFolder(input: string): string {
  return input
    .split('/')
    .map((seg) => slugSegment(seg, 60))
    .filter(Boolean)
    .join('/');
}

/**
 * Picks the folder for a question. `owners` maps folder → question id for
 * every folder already in the repository's index; a different question at
 * the same folder gets a suffix from its platform ID (or its local ID).
 */
export function questionPath(q: Question, base: string, owners: ReadonlyMap<string, string>): string {
  const rel = [platformFolder(q), subjectFolder(q.subject), topicFolder(q.topics), difficultyFolder(q), questionFolder(q)].join('/');
  let path = withBase(base, rel);
  const owner = owners.get(path);
  if (owner && owner !== q.id) {
    const suffix = slugSegment(q.platformQuestionId, 30) || q.id.slice(0, 8);
    path = `${path}--${suffix}`;
    const owner2 = owners.get(path);
    if (owner2 && owner2 !== q.id) path = `${path}-${q.id.slice(0, 8)}`;
  }
  return path;
}
