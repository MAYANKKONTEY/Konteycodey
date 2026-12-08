import { describe, expect, it } from 'vitest';
import { applyDraft, blankDraft, buildRecords, draftFromQuestion, validateDraft } from '../../src/core/draft';
import { QuestionSchema, SolutionSchema } from '../../src/core/model';
import { draft } from './helpers';

const NOW = new Date('2026-12-08T10:00:00.000Z');

describe('validateDraft', () => {
  it('requires title and subject', () => {
    const r = validateDraft(blankDraft());
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.title).toBeDefined();
      expect(r.errors.subject).toBeDefined();
    }
  });

  it('requires a language when code is present', () => {
    const r = validateDraft({ ...blankDraft(), title: 'x', subject: 'dsa', code: 'print(1)' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.language).toMatch(/language/i);
  });

  it('rejects invalid URLs', () => {
    const r = validateDraft({ ...blankDraft(), title: 'x', subject: 'dsa', url: 'leetcode.com/problems/x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.url).toBeDefined();
  });

  it('rejects an accepted question with zero attempts', () => {
    const r = validateDraft({ ...blankDraft(), title: 'x', subject: 'dsa', status: 'accepted', attemptCount: 0 });
    expect(r.ok).toBe(false);
  });

  it('rejects a solved date on an unsolved question and in the future', () => {
    const notSolved = validateDraft({ ...blankDraft(), title: 'x', subject: 'dsa', status: 'wrong_answer', solvedAt: NOW.toISOString() });
    expect(notSolved.ok).toBe(false);
    const future = validateDraft({
      ...blankDraft(),
      title: 'x',
      subject: 'dsa',
      status: 'accepted',
      solvedAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(future.ok).toBe(false);
  });

  it('trims text, turns empty strings into null and de-duplicates tags', () => {
    const d = draft({ description: '   ', topics: ['Arrays', ' Arrays ', '', 'Hash Maps'] });
    expect(d.description).toBeNull();
    expect(d.topics).toEqual(['Arrays', 'Hash Maps']);
  });
});

describe('buildRecords', () => {
  it('builds schema-valid question and solution records', () => {
    const code = 'def two_sum(nums, t):\n    seen = {}\n    \n';
    const d = draft({
      url: 'https://leetcode.com/problems/two-sum/description/',
      platformId: 'leetcode',
      language: 'python',
      code,
      status: 'accepted',
      attemptCount: 3,
      activeMinutes: 25,
      solvedAt: '2026-12-01T09:00:00.000Z',
    });
    const { question, solution } = buildRecords(d, NOW);
    expect(QuestionSchema.parse(question)).toEqual(question);
    expect(SolutionSchema.parse(solution)).toEqual(solution);
    expect(question.platformQuestionId).toBe('two-sum');
    expect(question.canonicalUrl).toBe('https://leetcode.com/problems/two-sum/');
    expect(question.dedupeKey).toBe('leetcode|id|two-sum');
    expect(question.activeSeconds).toBe(1500);
    expect(question.languages).toEqual(['python']);
    expect(question.sync.state).toBe('local_only');
    // Code is stored exactly as entered — including trailing whitespace.
    expect(solution?.code).toBe(code);
    expect(solution?.origin).toBe('submitted');
    expect(solution?.author).toBe('user');
  });

  it('stores unknowns as null, never as guesses', () => {
    const { question, solution } = buildRecords(draft(), NOW);
    expect(question.attemptCount).toBeNull();
    expect(question.activeSeconds).toBeNull();
    expect(question.solvedAt).toBeNull();
    expect(question.difficulty).toBe('unknown');
    expect(question.status).toBe('unknown');
    expect(question.companyTags).toEqual([]);
    expect(question.timeComplexity).toBeNull();
    expect(solution).toBeNull();
  });

  it('ignores a URL-derived ID from a different platform than the one chosen', () => {
    const { question } = buildRecords(draft({ url: 'https://leetcode.com/problems/two-sum/', platformId: 'other' }), NOW);
    expect(question.platformQuestionId).toBeNull();
    expect(question.dedupeKey).toBe('url|https://leetcode.com/problems/two-sum/');
  });
});

describe('applyDraft', () => {
  it('updates metadata, keeps identity fields and marks synced records pending', () => {
    const { question } = buildRecords(draft(), NOW);
    const synced = { ...question, sync: { ...question.sync, state: 'synced' as const } };
    const later = new Date('2026-12-09T10:00:00.000Z');
    const edited = applyDraft(synced, draft({ title: 'Two Sum', topics: ['Arrays'] }), later);
    expect(edited.id).toBe(question.id);
    expect(edited.createdAt).toBe(question.createdAt);
    expect(edited.updatedAt).toBe(later.toISOString());
    expect(edited.topics).toEqual(['Arrays']);
    expect(edited.sync.state).toBe('pending');
  });

  it('round-trips through the edit form', () => {
    const { question } = buildRecords(draft({ attemptCount: 2, activeMinutes: 10, notes: { approach: 'hash map', mistakes: '', learned: '', general: '' } }), NOW);
    const r = validateDraft(draftFromQuestion(question));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const again = applyDraft(question, r.draft, NOW);
      expect({ ...again, updatedAt: question.updatedAt }).toEqual(question);
    }
  });
});
