import { useLiveQuery } from 'dexie-react-hooks';
import type { AnalyticsInput } from '../core/analytics';
import { db } from '../db/database';

/** Everything the analytics engine needs, kept live as IndexedDB changes. */
export function useLibrary(): AnalyticsInput | undefined {
  return useLiveQuery(async () => {
    const [questions, attempts, sessions, events, reviews] = await Promise.all([
      db.questions.toArray(),
      db.attempts.toArray(),
      db.activitySessions.toArray(),
      db.events.toArray(),
      db.reviews.toArray(),
    ]);
    return { questions, attempts, sessions, events, reviews };
  }, []);
}
