import Dexie, { type EntityTable } from 'dexie';
import type { AiResult } from '../core/ai';
import {
  emptyNotes,
  type ActivitySession,
  type Attempt,
  type CaptureDraft,
  type ContributionSnapshot,
  type GithubCommit,
  type Question,
  type QuestionEvent,
  type RemoteDeletion,
  type Review,
  type Setting,
  type Solution,
  type SyncJob,
} from '../core/model';

export const DB_NAME = 'konteycodey';

/** A secret (GitHub token, Anthropic API key). Stored only in the extension's own origin. */
export interface SecretRecord {
  key: string;
  value: unknown;
}

/**
 * Local-first store (PRD §8). IndexedDB lives in the extension's origin, so
 * the popup, dashboard and background worker share one database. Content
 * scripts run in the page's origin and cannot open it: they send messages to
 * the background worker, which validates them and writes here.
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
  // v2
  events!: EntityTable<QuestionEvent, 'id'>;
  reviews!: EntityTable<Review, 'id'>;
  drafts!: EntityTable<CaptureDraft, 'id'>;
  githubCommits!: EntityTable<GithubCommit, 'sha'>;
  contributionSnapshots!: EntityTable<ContributionSnapshot, 'id'>;
  remoteDeletions!: EntityTable<RemoteDeletion, 'id'>;
  secrets!: EntityTable<SecretRecord, 'key'>;
  // v4
  aiResults!: EntityTable<AiResult, 'id'>;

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
    this.version(2)
      .stores({
        attempts: 'id, questionId, [questionId+attemptNumber], externalId, submittedAt',
        activitySessions: 'id, pageKey, questionId, startedAt, lastSeenAt',
        events: 'id, questionId, at, kind',
        reviews: 'id, questionId, reviewedAt',
        drafts: 'id, createdAt',
        githubCommits: 'sha, committedAt, kind, repo',
        contributionSnapshots: 'id, login, year',
        remoteDeletions: 'id, questionId',
        secrets: 'key',
      })
      .upgrade(async (tx) => {
        // v1 never wrote sessions or attempts; drop anything malformed.
        await tx.table('activitySessions').clear();
        // Give existing questions a starting point in their history.
        const questions = (await tx.table('questions').toArray()) as Question[];
        await tx.table('events').bulkAdd(
          questions.map((q) => ({
            id: `created-${q.id}`,
            questionId: q.id,
            at: q.createdAt,
            kind: 'created',
            from: null,
            to: q.status,
            via: null,
          })),
        );
      });
    this.version(3)
      .stores({})
      .upgrade(async (tx) => {
        // v3: the full set of learning-note prompts, related concepts, and
        // links between the parts of an assignment. Nothing is guessed:
        // new fields start empty.
        await tx
          .table('questions')
          .toCollection()
          .modify((q: Question) => {
            q.notes = { ...emptyNotes(), ...q.notes };
            q.concepts ??= [];
            q.assignment ??= null;
          });
      });
    // v4: answers from the optional AI assistant, kept apart from the
    // user's own notes and solutions.
    this.version(4).stores({ aiResults: 'id, questionId, task, createdAt' });
  }
}

export const db = new KonteyDatabase();
