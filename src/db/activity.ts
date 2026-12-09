/**
 * Reads the records the study tools need without loading the whole history:
 * every question (for solved dates and duplicate keys), plus events,
 * attempts, sessions and reviews from a recent window. Used by the popup and
 * the reminder, which only need today and recent streaks.
 */
import { addDays, parseDayKey, type AnalyticsInput } from '../core/analytics';
import type { Review } from '../core/model';
import { db } from './database';

export interface RecentActivity {
  input: AnalyticsInput;
  /** Every review, for the revision queue (its dates depend on the whole review history). */
  allReviews: Review[];
}

/** Records from local midnight `windowDays - 1` days before `today` onwards. */
export async function loadRecentActivity(today: string, windowDays: number): Promise<RecentActivity> {
  const since = parseDayKey(addDays(today, -(windowDays - 1))).toISOString();
  const [questions, events, attempts, sessions, allReviews] = await Promise.all([
    db.questions.toArray(),
    db.events.where('at').aboveOrEqual(since).toArray(),
    db.attempts.filter((a) => (a.submittedAt ?? a.createdAt) >= since).toArray(),
    db.activitySessions.where('startedAt').aboveOrEqual(since).toArray(),
    db.reviews.toArray(),
  ]);
  const reviews = allReviews.filter((r) => r.reviewedAt >= since);
  return { input: { questions, events, attempts, sessions, reviews }, allReviews };
}
