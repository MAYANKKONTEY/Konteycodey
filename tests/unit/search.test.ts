import { describe, expect, it } from 'vitest';
import { buildRecords } from '../../src/core/draft';
import type { Question } from '../../src/core/model';
import { paginate, searchQuestions } from '../../src/core/search';
import { draft } from './helpers';

let clock = Date.parse('2026-12-01T00:00:00.000Z');
function q(overrides: Parameters<typeof draft>[0], lang?: string): Question {
  clock += 60_000;
  const d = draft({ ...overrides, ...(lang ? { language: lang, code: 'x' } : {}) });
  return buildRecords(d, new Date(clock)).question;
}

const library: Question[] = [
  q({ title: 'Two Sum', platformId: 'leetcode', url: 'https://leetcode.com/problems/two-sum/', topics: ['Arrays', 'Hash Maps'], difficulty: 'easy', status: 'accepted', attemptCount: 1, activeMinutes: 10, solvedAt: '2026-11-30T12:00:00.000Z' }, 'python'),
  q({ title: 'Two Sum II - Input Array Is Sorted', platformId: 'leetcode', topics: ['Two Pointers'], difficulty: 'medium' }, 'cpp'),
  q({ title: 'Longest Substring Without Repeating Characters', platformId: 'leetcode', topics: ['Sliding Window', 'Strings'], difficulty: 'medium', status: 'wrong_answer' }, 'python'),
  q({ title: 'Employee Salaries', subject: 'dbms', platformId: 'hackerrank', topics: ['SQL'], difficulty: 'easy', notes: { approach: 'used a GROUP BY', mistakes: '', learned: '', general: '' } }, 'sql'),
  q({ title: 'Watermelon', subject: 'cp', platformId: 'codeforces', url: 'https://codeforces.com/problemset/problem/4/A', platformDifficulty: '800', difficulty: 'custom' }, 'cpp'),
];

describe('searchQuestions', () => {
  it('returns everything, newest first, with no query', () => {
    const r = searchQuestions(library);
    expect(r).toHaveLength(5);
    expect(r[0]!.title).toBe('Watermelon');
  });

  it('ranks exact title matches first', () => {
    const r = searchQuestions(library, { query: 'two sum' });
    expect(r.map((x) => x.title)).toEqual(['Two Sum', 'Two Sum II - Input Array Is Sorted']);
  });

  it('uses AND semantics across tokens', () => {
    expect(searchQuestions(library, { query: 'two sorted' }).map((x) => x.title)).toEqual(['Two Sum II - Input Array Is Sorted']);
    expect(searchQuestions(library, { query: 'two nonexistentword' })).toEqual([]);
  });

  it('matches topics, notes, languages and platform question IDs', () => {
    expect(searchQuestions(library, { query: 'sliding' })[0]!.title).toMatch(/Longest Substring/);
    expect(searchQuestions(library, { query: 'group by' })[0]!.title).toBe('Employee Salaries');
    expect(searchQuestions(library, { query: '4a' })[0]!.title).toBe('Watermelon');
    expect(searchQuestions(library, { query: 'sql' }).map((x) => x.title)).toEqual(['Employee Salaries']);
  });

  it('supports prefix matching', () => {
    expect(searchQuestions(library, { query: 'water' })[0]!.title).toBe('Watermelon');
  });

  it('filters by platform, difficulty, language, status, subject and topic', () => {
    expect(searchQuestions(library, { filters: { platformId: 'leetcode' } })).toHaveLength(3);
    expect(searchQuestions(library, { filters: { difficulty: 'easy' } })).toHaveLength(2);
    expect(searchQuestions(library, { filters: { language: 'cpp' } })).toHaveLength(2);
    expect(searchQuestions(library, { filters: { status: 'accepted' } })).toHaveLength(1);
    expect(searchQuestions(library, { filters: { subject: 'dbms' } })).toHaveLength(1);
    expect(searchQuestions(library, { filters: { topic: 'Strings' } })).toHaveLength(1);
    expect(searchQuestions(library, { query: 'two', filters: { language: 'python' } })).toHaveLength(1);
  });

  it('sorts by title and difficulty', () => {
    expect(searchQuestions(library, { sort: 'title' })[0]!.title).toBe('Employee Salaries');
    const byDiff = searchQuestions(library, { sort: 'difficulty' }).map((x) => x.difficulty);
    expect(byDiff).toEqual(['easy', 'easy', 'medium', 'medium', 'custom']);
  });

  it('keeps unknown solve dates last when sorting by solved date', () => {
    const r = searchQuestions(library, { sort: 'solved', direction: 'asc' });
    expect(r[0]!.title).toBe('Two Sum');
  });

  it('does not mutate its input', () => {
    const copy = [...library];
    searchQuestions(library, { sort: 'title' });
    expect(library).toEqual(copy);
  });
});

describe('paginate', () => {
  it('clamps pages and never divides by zero', () => {
    expect(paginate([], 1, 25)).toEqual({ items: [], page: 1, pageCount: 1 });
    expect(paginate([1, 2, 3], 9, 2)).toEqual({ items: [3], page: 2, pageCount: 2 });
    expect(paginate([1, 2, 3], 0, 2)).toEqual({ items: [1, 2], page: 1, pageCount: 2 });
  });
});
