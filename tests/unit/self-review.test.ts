import { describe, expect, it } from 'vitest';
import { buildRecords, type QuestionDraftInput } from '../../src/core/draft';
import type { Attempt, Question, Review } from '../../src/core/model';
import { MIN_PEERS_FOR_AVERAGE, SELF_CHECK_PROMPTS, selfReview } from '../../src/core/self-review';
import { draft } from './helpers';

const NOW = new Date('2026-12-01T12:00:00.000Z');
const TODAY = '2026-12-05';

function question(overrides: Partial<QuestionDraftInput> = {}, extra: Partial<Question> = {}) {
  const { question: q, solution } = buildRecords(draft(overrides), NOW);
  return { q: { ...q, ...extra }, solutions: solution ? [solution] : [] };
}

function attempt(q: Question, n: number, status: Attempt['status']): Attempt {
  return {
    id: `a${n}`,
    questionId: q.id,
    attemptNumber: n,
    status,
    language: null,
    code: null,
    activeSeconds: null,
    provenance: 'manual',
    externalId: null,
    platformVerdict: status === 'wrong_answer' ? 'WRONG_ANSWER' : null,
    runtimeMs: null,
    memoryKb: null,
    submittedAt: null,
    createdAt: NOW.toISOString(),
  };
}

const byId = (r: ReturnType<typeof selfReview>) => Object.fromEntries(r.items.map((i) => [i.id, i]));

describe('review without AI', () => {
  it('asks for what is missing on a bare question, and guesses nothing', () => {
    const { q, solutions } = question();
    const r = selfReview({ question: q, attempts: [], solutions, reviews: [], library: [q], today: TODAY });
    const items = byId(r);
    expect(items.result).toMatchObject({ tone: 'todo', action: 'edit' });
    expect(items.result!.text).toContain('No result recorded');
    expect(items.code!.tone).toBe('todo');
    expect(items.complexity!.text).toBe('Write down the time and space complexity.');
    expect(items.approach!.tone).toBe('todo');
    expect(items.learned!.tone).toBe('todo');
    expect(items.again!.tone).toBe('todo');
    expect(items.revision).toMatchObject({ tone: 'info' });
    expect(items.mistakes).toBeUndefined(); // no failed attempts recorded
    expect(items.time).toBeUndefined(); // no time recorded
    expect(r.todo).toBe(r.items.filter((i) => i.tone === 'todo').length);
    expect(r.prompts).toBe(SELF_CHECK_PROMPTS);
  });

  it('marks what the user recorded as done', () => {
    const { q, solutions } = question({
      status: 'accepted',
      language: 'python',
      code: 'def two_sum(): pass',
      timeComplexity: 'O(n)',
      spaceComplexity: 'O(n)',
      revisionStatus: 'mastered',
      notes: {
        problem: '',
        initialApproach: '',
        mistakes: '',
        whyFailed: '',
        approach: 'Hash map of seen values.',
        explanation: '',
        learned: 'Trade space for time.',
        general: '',
        canSolveAgain: 'yes',
      },
    });
    const r = selfReview({ question: q, attempts: [], solutions, reviews: [], library: [q], today: TODAY });
    expect(r.items.every((i) => i.tone !== 'todo')).toBe(true);
    expect(r.todo).toBe(0);
    const items = byId(r);
    expect(items.code!.text).toBe('Your code is saved (Python).');
    expect(items.complexity!.text).toContain('time O(n), space O(n)');
    expect(items.revision!.text).toBe('Marked as mastered.');
  });

  it('summarises failed attempts and asks for a note on what went wrong', () => {
    const { q, solutions } = question({ status: 'accepted' });
    const attempts = [attempt(q, 1, 'wrong_answer'), attempt(q, 2, 'wrong_answer'), attempt(q, 3, 'time_limit_exceeded'), attempt(q, 4, 'accepted')];
    const items = byId(selfReview({ question: q, attempts, solutions, reviews: [], library: [q], today: TODAY }));
    expect(items.result!.text).toBe('Accepted after 4 attempts.');
    expect(items.mistakes).toMatchObject({ tone: 'todo', action: 'edit' });
    expect(items.mistakes!.text).toContain('3 failed attempts');
    expect(items.mistakes!.text).toContain('Wrong answer ×2');

    const noted = { ...q, notes: { ...q.notes, whyFailed: 'Off by one.' } };
    expect(byId(selfReview({ question: noted, attempts, solutions, reviews: [], library: [noted], today: TODAY })).mistakes!.tone).toBe('done');
  });

  it('follows the revision schedule', () => {
    const { q, solutions } = question({ status: 'accepted', revisionStatus: 'needs_revision' });
    const due = byId(selfReview({ question: q, attempts: [], solutions, reviews: [], library: [q], today: TODAY })).revision!;
    expect(due).toMatchObject({ tone: 'todo', action: 'revision' });
    expect(due.text).toContain('overdue');

    const reviews: Review[] = [{ id: 'r1', questionId: q.id, reviewedAt: '2026-12-05T10:00:00.000Z', outcome: 'good' }];
    const later = byId(selfReview({ question: q, attempts: [], solutions, reviews, library: [q], today: TODAY })).revision!;
    expect(later.tone).toBe('info');
    expect(later.text).toMatch(/^Next revision on .*2026\.$/);
    expect(later.text).not.toContain('2026-12');
  });

  it('compares time only with enough of the user’s own questions of the same difficulty', () => {
    const { q, solutions } = question({ difficulty: 'medium' }, { activeSeconds: 1800 });
    const peer = (s: number, difficulty: Question['difficulty'] = 'medium') => ({ ...question({ difficulty }).q, activeSeconds: s });
    const few = [peer(600), peer(1200)];
    expect(byId(selfReview({ question: q, attempts: [], solutions, reviews: [], library: [q, ...few], today: TODAY })).time).toBeUndefined();

    const enough = [peer(600), peer(1200), peer(1800), peer(99_999, 'hard')];
    expect(enough.filter((p) => p.difficulty === 'medium').length).toBe(MIN_PEERS_FOR_AVERAGE);
    const time = byId(selfReview({ question: q, attempts: [], solutions, reviews: [], library: [q, ...enough], today: TODAY })).time!;
    expect(time.tone).toBe('info');
    expect(time.text).toBe('You spent 30m. Your average for Medium questions is 20m (from 3 other questions).');
  });

  it('uses the platform’s attempt count when it is higher than the attempts on record', () => {
    const { q, solutions } = question({ status: 'accepted' });
    const imported = { ...q, attemptCount: 5 };
    const items = byId(selfReview({ question: imported, attempts: [attempt(q, 1, 'accepted')], solutions, reviews: [], library: [imported], today: TODAY }));
    expect(items.result!.text).toBe('Accepted after 5 attempts.');
  });

  it('reads the user’s “can I solve it again” answer as written', () => {
    const { q, solutions } = question();
    const withHints = { ...q, notes: { ...q.notes, canSolveAgain: 'with_hints' as const } };
    const item = byId(selfReview({ question: withHints, attempts: [], solutions, reviews: [], library: [withHints], today: TODAY })).again!;
    expect(item).toMatchObject({ tone: 'todo', action: 'revision' });
    expect(item.text).toContain('You said: Only with hints.');
  });
});
