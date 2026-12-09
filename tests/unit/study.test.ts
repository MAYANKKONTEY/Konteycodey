import { describe, expect, it } from 'vitest';
import { dayKey, type AnalyticsInput } from '../../src/core/analytics';
import { buildRecords } from '../../src/core/draft';
import type { ActivitySession, Attempt, Question } from '../../src/core/model';
import { parseSettings } from '../../src/core/settings';
import {
  dayProgress,
  describeGoal,
  formatHour,
  goalFromSettings,
  nextReminderAt,
  reminderText,
  studySummary,
  type DailyGoal,
} from '../../src/core/study';
import { draft } from './helpers';

/** Local noon on a day relative to `base`, so tests pass in any time zone. */
const BASE = new Date(2026, 11, 9, 12, 0, 0);
const at = (daysAgo: number, hour = 12) => new Date(BASE.getFullYear(), BASE.getMonth(), BASE.getDate() - daysAgo, hour).toISOString();
const TODAY = dayKey(BASE);

let n = 0;
function question(title: string): Question {
  return buildRecords(draft({ title, platformId: 'leetcode' }), new Date(at(400))).question;
}
function attempt(q: Question, daysAgo: number): Attempt {
  n++;
  const t = at(daysAgo);
  return {
    id: `a${n}`,
    questionId: q.id,
    attemptNumber: n,
    status: 'wrong_answer',
    language: null,
    code: null,
    activeSeconds: null,
    provenance: 'manual',
    externalId: null,
    platformVerdict: null,
    runtimeMs: null,
    memoryKb: null,
    submittedAt: t,
    createdAt: t,
  };
}
function session(q: Question, daysAgo: number, activeSeconds: number): ActivitySession {
  n++;
  const t = at(daysAgo);
  return {
    id: `s${n}`,
    pageKey: q.dedupeKey,
    questionId: q.id,
    platformId: 'leetcode',
    url: null,
    title: null,
    startedAt: t,
    lastSeenAt: t,
    endedAt: t,
    activeSeconds,
    elapsedSeconds: activeSeconds,
    trigger: 'auto',
  };
}
const input = (parts: Partial<AnalyticsInput>): AnalyticsInput => ({ questions: [], attempts: [], sessions: [], events: [], reviews: [], ...parts });

const qa = question('A');
const qb = question('B');
const qc = question('C');
const NO_GOAL: DailyGoal = { questions: null, minutes: null };

describe('daily goal', () => {
  it('is met only when every set target is reached', () => {
    expect(dayProgress(NO_GOAL, TODAY, 5, 3600).met).toBeNull();
    expect(dayProgress({ questions: 2, minutes: null }, TODAY, 2, 0).met).toBe(true);
    expect(dayProgress({ questions: 2, minutes: null }, TODAY, 1, 99_999).met).toBe(false);
    expect(dayProgress({ questions: null, minutes: 30 }, TODAY, 0, 30 * 60).met).toBe(true);
    // 29 min 59 s is not 30 minutes.
    expect(dayProgress({ questions: null, minutes: 30 }, TODAY, 9, 30 * 60 - 1).met).toBe(false);
    expect(dayProgress({ questions: 1, minutes: 30 }, TODAY, 1, 10 * 60).met).toBe(false);
  });

  it('counts distinct questions per day from recorded activity and finds the goal streak', () => {
    const data = input({
      questions: [qa, qb, qc],
      attempts: [
        attempt(qa, 3),
        attempt(qb, 3),
        attempt(qa, 2),
        attempt(qa, 2), // same question twice: counts once
        attempt(qa, 1),
        attempt(qb, 1),
        attempt(qa, 0),
        attempt(qc, 0),
      ],
    });
    const s = studySummary(data, { questions: 2, minutes: null }, TODAY);
    expect(s.week.map((d) => d.practised)).toEqual([0, 0, 0, 2, 1, 2, 2]);
    expect(s.today).toMatchObject({ practised: 2, met: true });
    expect(s.metThisWeek).toBe(3);
    expect(s.goalStreak).toBe(2); // yesterday and today; two days ago had one question
    expect(s.streak.current).toBe(4); // any practice: four days in a row
    expect(s.capped).toEqual({ goalStreak: false, streak: false });
  });

  it('does not break the goal streak while today is still in progress', () => {
    const data = input({ questions: [qa], sessions: [session(qa, 2, 1800), session(qa, 1, 1800), session(qa, 0, 600)] });
    const s = studySummary(data, { questions: null, minutes: 30 }, TODAY);
    expect(s.today).toMatchObject({ activeMinutes: 10, met: false });
    expect(s.goalStreak).toBe(2);
  });

  it('has no goal streak or met days without a goal', () => {
    const s = studySummary(input({ questions: [qa], attempts: [attempt(qa, 0)] }), NO_GOAL, TODAY);
    expect(s.today.met).toBeNull();
    expect(s.metThisWeek).toBe(0);
    expect(s.goalStreak).toBe(0);
    expect(s.streak.current).toBe(1);
  });

  it('marks streaks that reach the edge of a partial window', () => {
    const data = input({ questions: [qa], attempts: [attempt(qa, 2), attempt(qa, 1), attempt(qa, 0)] });
    const s = studySummary(data, { questions: 1, minutes: null }, TODAY, 3);
    expect(s.goalStreak).toBe(3);
    expect(s.capped).toEqual({ goalStreak: true, streak: true });
  });

  it('describes the goal in words', () => {
    expect(describeGoal(NO_GOAL)).toBeNull();
    expect(describeGoal({ questions: 1, minutes: null })).toBe('1 question a day');
    expect(describeGoal({ questions: 3, minutes: 45 })).toBe('3 questions and 45 active minutes a day');
  });

  it('reads goal and reminder settings, rejecting out-of-range values', () => {
    const s = parseSettings({ dailyGoalQuestions: 3, dailyGoalMinutes: 4, reminderHour: 25, revisionReminders: 'yes' });
    expect(goalFromSettings(s)).toEqual({ questions: 3, minutes: null });
    expect(s.reminderHour).toBe(19);
    expect(s.revisionReminders).toBe(false);
    expect(parseSettings({}).setupDone).toBe(false);
    expect(parseSettings({ dailyGoalQuestions: 2.5 }).dailyGoalQuestions).toBeNull();
  });
});

describe('revision reminder', () => {
  it('fires at the next occurrence of the chosen local hour', () => {
    const morning = new Date(2026, 11, 9, 8, 30);
    expect(nextReminderAt(morning, 19)).toEqual(new Date(2026, 11, 9, 19, 0));
    expect(nextReminderAt(new Date(2026, 11, 9, 19, 0), 19)).toEqual(new Date(2026, 11, 10, 19, 0));
    expect(nextReminderAt(new Date(2026, 11, 31, 22, 0), 7)).toEqual(new Date(2027, 0, 1, 7, 0));
  });

  it('formats hours for the time picker', () => {
    expect([0, 9, 12, 19].map(formatHour)).toEqual(['12 am', '9 am', '12 pm', '7 pm']);
  });

  it('says nothing when nothing is due and the goal is met or not set', () => {
    const met = dayProgress({ questions: 1, minutes: null }, TODAY, 1, 0);
    expect(reminderText({ due: 0, goal: { questions: 1, minutes: null }, today: met })).toBeNull();
    expect(reminderText({ due: 0, goal: NO_GOAL, today: dayProgress(NO_GOAL, TODAY, 0, 0) })).toBeNull();
  });

  it('names due revisions and an unmet goal with real numbers', () => {
    const goal = { questions: 3, minutes: 60 };
    const today = dayProgress(goal, TODAY, 1, 25 * 60);
    expect(reminderText({ due: 1, goal: NO_GOAL, today: dayProgress(NO_GOAL, TODAY, 0, 0) })).toEqual({
      title: '1 question due for revision',
      message: 'Open konteyCodey to see the list.',
    });
    expect(reminderText({ due: 4, goal, today })).toEqual({
      title: '4 questions due for revision',
      message: "Today's goal: 1 of 3 questions, 25 of 60 minutes. Open konteyCodey to see the list.",
    });
    expect(reminderText({ due: 0, goal, today })).toEqual({
      title: 'Daily goal not reached yet',
      message: "Today's goal: 1 of 3 questions, 25 of 60 minutes. Open konteyCodey to pick a question.",
    });
  });
});
