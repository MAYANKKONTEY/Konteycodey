/**
 * Study tools: a daily goal, how often it was met, and the text of the
 * optional revision reminder. Pure functions over recorded data only:
 * nothing here invents activity, and a day with no records counts as zero.
 */
import { addDays, dailyActivity, isActiveDay, practisedByDay, streaks, type AnalyticsInput, type DayActivity } from './analytics';

export { GOAL_MINUTE_RANGE, GOAL_QUESTION_RANGE } from './study-limits';

/** Either target may be unset; with both unset there is no goal. */
export interface DailyGoal {
  /** Distinct questions practised (saved, solved, attempted, reviewed, notes edited or opened with the tracker running). */
  questions: number | null;
  /** Active minutes the tracker estimated on question pages. */
  minutes: number | null;
}

export const goalFromSettings = (s: { dailyGoalQuestions: number | null; dailyGoalMinutes: number | null }): DailyGoal => ({
  questions: s.dailyGoalQuestions,
  minutes: s.dailyGoalMinutes,
});

export const hasGoal = (g: DailyGoal) => g.questions !== null || g.minutes !== null;

export interface DayProgress {
  date: string;
  practised: number;
  activeMinutes: number;
  /** Whether every target that is set was reached; null when no goal is set. */
  met: boolean | null;
}

export function dayProgress(goal: DailyGoal, date: string, practised: number, activeSeconds: number): DayProgress {
  const activeMinutes = Math.floor(activeSeconds / 60);
  const met = hasGoal(goal)
    ? (goal.questions === null || practised >= goal.questions) && (goal.minutes === null || activeMinutes >= goal.minutes)
    : null;
  return { date, practised, activeMinutes, met };
}

export interface StudySummary {
  goal: DailyGoal;
  today: DayProgress;
  /** The last seven days, oldest first, ending today. */
  week: DayProgress[];
  /** Days in `week` that met the goal (0 when no goal is set). */
  metThisWeek: number;
  /**
   * Days in a row that met the current goal, ending today, or yesterday while
   * today is still in progress. The current goal is applied to past days.
   */
  goalStreak: number;
  /** Days in a row with any recorded practice (same rule as the Overview). */
  streak: { current: number; longest: number };
  /**
   * When the records cover only the last N days (the popup reads a window),
   * a streak that reaches the window's start is shown as "N+".
   */
  capped: { goalStreak: boolean; streak: boolean };
}

/**
 * @param windowDays set when `input` holds only records from the last
 *   `windowDays` days, so streaks that reach the window's edge are marked.
 */
export function studySummary(input: AnalyticsInput, goal: DailyGoal, today: string, windowDays: number | null = null): StudySummary {
  const practised = practisedByDay(input);
  const days = dailyActivity(input);
  const progressOn = (date: string) => dayProgress(goal, date, practised.get(date) ?? 0, days.get(date)?.activeSeconds ?? 0);

  const week = Array.from({ length: 7 }, (_, i) => progressOn(addDays(today, i - 6)));
  const todayProgress = week[6]!;

  let goalStreak = 0;
  if (hasGoal(goal)) {
    let cursor = todayProgress.met ? today : addDays(today, -1);
    const limit = windowDays ?? Number.POSITIVE_INFINITY;
    while (goalStreak < limit && progressOn(cursor).met) {
      goalStreak++;
      cursor = addDays(cursor, -1);
    }
  }

  const active = new Set([...days.values()].filter((d: DayActivity) => isActiveDay(d)).map((d) => d.date));
  const streak = streaks(active, today);
  const reachesEdge = (n: number) => windowDays !== null && n >= windowDays - 1;

  return {
    goal,
    today: todayProgress,
    week,
    metThisWeek: week.filter((d) => d.met).length,
    goalStreak,
    streak,
    capped: { goalStreak: reachesEdge(goalStreak), streak: reachesEdge(streak.current) },
  };
}

/** Plain-language goal, e.g. "3 questions and 60 minutes a day". */
export function describeGoal(goal: DailyGoal): string | null {
  const parts = [
    goal.questions !== null ? `${goal.questions} question${goal.questions === 1 ? '' : 's'}` : null,
    goal.minutes !== null ? `${goal.minutes} active minute${goal.minutes === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  return parts.length ? `${parts.join(' and ')} a day` : null;
}

// ---------------------------------------------------------------------------
// Revision reminder (optional; needs the "notifications" permission)
// ---------------------------------------------------------------------------

/** Name of the reminder alarm and its notification. */
export const REMINDER_ALARM = 'konteycodey-reminder';

export const REMINDER_HOURS = Array.from({ length: 24 }, (_, h) => h);

export function formatHour(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'am' : 'pm'}`;
}

/** The next local time at `hour`:00 strictly after `now`. */
export function nextReminderAt(now: Date, hour: number): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

export interface ReminderInput {
  /** Questions due for revision today or overdue. */
  due: number;
  goal: DailyGoal;
  today: DayProgress;
}

/**
 * What the reminder says, or null when there is nothing to remind about
 * (no revisions due and the goal is met or not set).
 */
export function reminderText({ due, goal, today }: ReminderInput): { title: string; message: string } | null {
  const goalOpen = today.met === false;
  if (due === 0 && !goalOpen) return null;
  const progress: string[] = [];
  if (goalOpen) {
    if (goal.questions !== null) progress.push(`${today.practised} of ${goal.questions} question${goal.questions === 1 ? '' : 's'}`);
    if (goal.minutes !== null) progress.push(`${today.activeMinutes} of ${goal.minutes} minutes`);
  }
  const goalLine = progress.length ? `Today's goal: ${progress.join(', ')}.` : null;
  if (due > 0) {
    return {
      title: `${due} question${due === 1 ? '' : 's'} due for revision`,
      message: [goalLine, 'Open konteyCodey to see the list.'].filter(Boolean).join(' '),
    };
  }
  return { title: 'Daily goal not reached yet', message: `${goalLine} Open konteyCodey to pick a question.` };
}
