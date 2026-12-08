import Dexie, { type EntityTable } from 'dexie';
import type { ActivitySession, Attempt, Question, Setting, Solution, SyncJob } from '../core/model';

export const DB_NAME = 'konteycodey';

/**
 * Local-first store (PRD §8). IndexedDB lives in the extension's origin, so
 * the popup, dashboard and background worker share one database. Content
 * scripts (Phase 2) run in the page's origin and must go through the
 * background worker via messages.
 *
 * Schema changes: add a new `this.version(n)` block with an upgrade
 * function; never edit a published version in place.
 */
export class KonteyDatabase extends Dexie {
  questions!: EntityTable<Question, 'id'>;
  solutions!: EntityTable<Solution, 'id'>;
  attempts!: EntityTable<Attempt, 'id'>;
  activitySessions!: EntityTable<ActivitySession, 'id'>;
  syncJobs!: EntityTable<SyncJob, 'id'>;
  settings!: EntityTable<Setting, 'key'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      questions:
        'id, &dedupeKey, platformId, subject, difficulty, status, createdAt, updatedAt, solvedAt, *topics, *languages, sync.state',
      solutions: 'id, questionId, [questionId+language], createdAt',
      attempts: 'id, questionId, [questionId+attemptNumber]',
      activitySessions: 'id, questionId, startedAt',
      syncJobs: 'id, questionId, state, nextRunAt',
      settings: 'key',
    });
  }
}

export const db = new KonteyDatabase();
