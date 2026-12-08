import { describe, expect, it } from 'vitest';
import {
  acceptedSubmissions,
  breakdown,
  dailyActivity,
  lastMonths,
  monthlyProgress,
  practisedByDay,
  practisedTopics,
  sliceFor,
  statusCounts,
  streaks,
  totals,
  type AnalyticsInput,
} from '../../src/core/analytics';
import { buildRecords } from '../../src/core/draft';
import { reviewPlan, revisionQueue } from '../../src/core/insights';
import type { ActivitySession, Attempt, Question, QuestionEvent } from '../../src/core/model';
import { searchQuestions } from '../../src/core/search';
import { draft } from './helpers';

let clock = Date.parse('2026-10-01T12:00:00.000Z');
function q(overrides: Parameters<typeof draft>[0], lang?: string, createdAt?: string): Question {
  clock += 60_000;
  const d = draft({ ...overrides, ...(lang ? { language: lang, code: 'x' } : {}) });
  return buildRecords(d, new Date(createdAt ?? clock)).question;
}

let n = 0;
function attempt(question: Question, status: Attempt['status'], submittedAt: string, language: string | null = null): Attempt {
  n++;
  return {
    id: `a${n}`,
    questionId: question.id,
    attemptNumber: n,
    status,
    language,
    code: null,
    activeSeconds: null,
    provenance: 'manual',
    externalId: null,
    platformVerdict: null,
    runtimeMs: null,
    memoryKb: null,
    submittedAt,
    createdAt: submittedAt,
  };
}

function session(question: Question | null, startedAt: string, activeSeconds: number): ActivitySession {
  n++;
  return {
    id: `s${n}`,
    pageKey: question ? question.dedupeKey : 'leetcode|slug|unsaved',
    questionId: question?.id ?? null,
    platformId: 'leetcode',
    url: null,
    title: null,
    startedAt,
    lastSeenAt: startedAt,
    endedAt: startedAt,
    activeSeconds,
    elapsedSeconds: activeSeconds,
    trigger: 'auto',
  };
}

const twoSum = q(
  { title: 'Two Sum', platformId: 'leetcode', topics: ['Arrays', 'Hash Maps'], difficulty: 'easy', status: 'accepted', solvedAt: '2026-11-03T12:00:00.000Z', activeMinutes: 10 },
  'python',
  '2026-11-01T12:00:00.000Z',
);
const threeSum = q(
  { title: '3Sum', platformId: 'leetcode', topics: ['Arrays', 'Two Pointers'], difficulty: 'medium', status: 'wrong_answer' },
  'cpp',
  '2026-12-02T12:00:00.000Z',
);
const salaries = q({ title: 'Employee Salaries', subject: 'dbms', platformId: 'hackerrank', topics: ['SQL'], difficulty: 'easy' }, 'sql', '2026-12-03T12:00:00.000Z');
const watermelon = q(
  { title: 'Watermelon', subject: 'cp', platformId: 'codeforces', platformDifficulty: '800', difficulty: 'custom', status: 'accepted', solvedAt: '2026-12-04T12:00:00.000Z' },
  'cpp',
  '2026-12-04T12:00:00.000Z',
);

const created = (question: Question, via: QuestionEvent['via'] = null): QuestionEvent => ({
  id: `e-${question.id}`,
  questionId: question.id,
  at: question.createdAt,
  kind: 'created',
  from: null,
  to: null,
  via,
});

const lib: AnalyticsInput = {
  questions: [twoSum, threeSum, salaries, watermelon],
  attempts: [
    attempt(twoSum, 'wrong_answer', '2026-11-03T11:00:00.000Z', 'python'),
    attempt(twoSum, 'accepted', '2026-11-03T12:00:00.000Z', 'python'),
    attempt(threeSum, 'wrong_answer', '2026-12-02T12:00:00.000Z', 'cpp'),
    attempt(watermelon, 'accepted', '2026-12-04T12:00:00.000Z', 'cpp'),
  ],
  sessions: [session(twoSum, '2026-11-03T10:00:00.000Z', 600), session(null, '2026-12-05T10:00:00.000Z', 300)],
  events: [created(twoSum), created(threeSum), created(salaries), created(watermelon, 'import')],
  reviews: [],
};

describe('totals and breakdowns', () => {
  it('counts unknown outcomes out of the success rate', () => {
    const t = totals(lib);
    expect(t.questions).toBe(4);
    expect(t.solved).toBe(2);
    // salaries has an unknown status, so 2 accepted of 3 known.
    expect(t.successRate).toBeCloseTo((2 / 3) * 100);
    expect(t.platforms).toBe(3);
    expect(t.languages).toBe(3);
  });

  it('counts a question once in each of its topics', () => {
    const rows = breakdown(lib, 'topic');
    expect(rows.find((r) => r.key === 'Arrays')!.questions).toBe(2);
    expect(rows.reduce((s, r) => s + r.questions, 0)).toBeGreaterThan(lib.questions.length);
  });

  it('counts accepted submissions, not accepted questions', () => {
    expect(acceptedSubmissions(lib.attempts)).toBe(2);
  });
});

describe('drill-down slices', () => {
  it('keeps only the group and the records that follow its questions', () => {
    const s = sliceFor(lib, 'platform', 'leetcode');
    expect(s.questions.map((x) => x.title).sort()).toEqual(['3Sum', 'Two Sum']);
    expect(s.attempts).toHaveLength(3);
    expect(s.events).toHaveLength(2);
    // The unsaved page's session belongs to no question, so no group.
    expect(s.sessions).toHaveLength(1);
  });

  it('slices by topic and by language', () => {
    expect(sliceFor(lib, 'topic', 'Arrays').questions).toHaveLength(2);
    expect(sliceFor(lib, 'language', 'cpp').questions.map((x) => x.title).sort()).toEqual(['3Sum', 'Watermelon']);
    expect(sliceFor(lib, 'subject', 'nope').questions).toEqual([]);
  });

  it('builds zero-filled months ending this month', () => {
    expect(lastMonths('2026-03-15', 4)).toEqual(['2025-12', '2026-01', '2026-02', '2026-03']);
    const months = monthlyProgress(sliceFor(lib, 'platform', 'leetcode'), '2026-12-08', 3);
    expect(months.map((m) => m.date)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(months.map((m) => m.solved)).toEqual([0, 1, 0]);
    expect(months.map((m) => m.attempts)).toEqual([0, 2, 1]);
    expect(months[1]!.activeSeconds).toBe(600);
  });

  it('ranks most and least practised topics without the no-topic bucket', () => {
    const extra = q({ title: 'Untagged', platformId: 'leetcode', topics: [] });
    const t = practisedTopics({ questions: [...lib.questions, extra], attempts: lib.attempts }, 1);
    expect(t.most.map((r) => r.key)).toEqual(['Arrays']);
    expect(t.least).toHaveLength(1);
    expect(t.least[0]!.key).not.toBe('(no topic)');
    expect(practisedTopics({ questions: [], attempts: [] })).toEqual({ most: [], least: [] });
  });

  it('counts outcomes, keeping unknown as its own group', () => {
    const c = statusCounts(lib.questions);
    expect(c[0]).toEqual({ status: 'accepted', count: 2 });
    expect(c.find((x) => x.status === 'unknown')!.count).toBe(1);
  });
});

describe('daily activity', () => {
  it('does not count an import as a save, but counts what happened', () => {
    const days = dailyActivity(lib);
    expect(days.get('2026-12-04')!.saved).toBe(0);
    expect(days.get('2026-12-04')!.solved).toBe(1);
    expect(days.get('2026-12-03')!.saved).toBe(1);
  });

  it('counts a question once per day however much happened to it', () => {
    expect(practisedByDay(lib).get('2026-11-03')).toBe(1);
  });

  it('keeps a streak alive until today ends', () => {
    const active = new Set(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(streaks(active, '2026-12-08')).toEqual({ current: 3, longest: 3 });
    expect(streaks(active, '2026-12-10').current).toBe(0);
  });
});

describe('revision intervals', () => {
  const learning = { ...twoSum, revisionStatus: 'learning' as const };

  it('uses the intervals from settings', () => {
    const review = { id: 'r1', questionId: learning.id, reviewedAt: '2026-12-01T12:00:00.000Z', outcome: 'good' as const };
    expect(reviewPlan(learning, [review], '2026-12-08')!.due).toBe('2026-12-04');
    expect(reviewPlan(learning, [review], '2026-12-08', [2, 5, 9])!.due).toBe('2026-12-06');
    expect(revisionQueue([learning], [review], '2026-12-08', [2, 5, 9])[0]!.overdueDays).toBe(2);
  });

  it('falls back to the default ladder when given none', () => {
    expect(reviewPlan(learning, [], '2026-12-08', [])!.due).toBe('2026-11-04');
  });
});

describe('date range filter', () => {
  it('filters by saved date by default, inclusive on both ends', () => {
    const r = searchQuestions(lib.questions, { filters: { from: '2026-12-02', to: '2026-12-03' } });
    expect(r.map((x) => x.title).sort()).toEqual(['3Sum', 'Employee Salaries']);
  });

  it('filters by solved date and leaves out questions never solved', () => {
    const r = searchQuestions(lib.questions, { filters: { dateField: 'solved', from: '2026-11-01' } });
    expect(r.map((x) => x.title).sort()).toEqual(['Two Sum', 'Watermelon']);
  });
});
