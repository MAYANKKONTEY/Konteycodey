/**
 * Canonical record shapes (PRD §4.1, §8).
 *
 * Zod schemas are the single source of truth: TypeScript types are inferred
 * from them, and the same schemas validate anything that crosses a trust
 * boundary (backup imports today; content-script messages from Phase 2).
 *
 * Conventions
 * - All timestamps are ISO-8601 strings in UTC (`...Z`). The UI converts to
 *   the user's local timezone for display (PRD §14.12).
 * - Unknown information is `null`, never a guessed default (PRD §14.1).
 * - Every important metadata field can carry a provenance marker (PRD §4.1).
 */
import { z } from 'zod';
import {
  NORMALIZED_DIFFICULTIES,
  REVISION_STATUSES,
  SUBMISSION_STATUSES,
} from './taxonomy';

export const SCHEMA_VERSION = 1 as const;

export const PLATFORM_IDS = ['nextwave', 'leetcode', 'hackerrank', 'codechef', 'codeforces', 'other'] as const;
export const PlatformIdSchema = z.enum(PLATFORM_IDS);
export type PlatformId = z.infer<typeof PlatformIdSchema>;

/** Where a field's value came from. */
export const PROVENANCES = ['extracted', 'derived', 'suggested', 'manual'] as const;
export const ProvenanceSchema = z.enum(PROVENANCES);
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  extracted: 'Extracted from platform',
  derived: 'Derived from available evidence',
  suggested: 'Suggested by classification',
  manual: 'Entered by you',
};

/** Fields whose origin is tracked. */
export const TRACKED_FIELDS = [
  'title',
  'url',
  'platformQuestionId',
  'description',
  'subject',
  'topics',
  'difficulty',
  'status',
  'attemptCount',
  'activeSeconds',
  'solvedAt',
  'timeComplexity',
  'spaceComplexity',
  'companyTags',
] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

const isoDate = z.iso.datetime({ offset: false });
const nullableText = z.string().nullable();

export const LearningNotesSchema = z.object({
  approach: nullableText,
  mistakes: nullableText,
  learned: nullableText,
  general: nullableText,
});
export type LearningNotes = z.infer<typeof LearningNotesSchema>;

export const SYNC_STATES = ['local_only', 'pending', 'synced', 'error'] as const;
export const SyncInfoSchema = z.object({
  state: z.enum(SYNC_STATES),
  remotePath: nullableText,
  lastSyncedAt: isoDate.nullable(),
  lastError: nullableText,
});
export type SyncInfo = z.infer<typeof SyncInfoSchema>;

export const QuestionSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Unique identity used for duplicate detection; see core/identity.ts. */
  dedupeKey: z.string().min(1),

  platformId: PlatformIdSchema,
  /** Free-text platform name when platformId is `other`. */
  platformLabel: nullableText,
  platformQuestionId: nullableText,
  url: nullableText,
  canonicalUrl: nullableText,

  title: z.string().min(1).max(500),
  description: nullableText,

  subject: z.string().min(1),
  topics: z.array(z.string().min(1)),
  subtopic: nullableText,
  questionType: nullableText,
  companyTags: z.array(z.string().min(1)),

  /** The platform's own difficulty label, preserved verbatim. */
  platformDifficulty: nullableText,
  difficulty: z.enum(NORMALIZED_DIFFICULTIES),

  status: z.enum(SUBMISSION_STATUSES),
  /** Denormalized from this question's solutions, for indexing/filters. */
  languages: z.array(z.string().min(1)),

  /** Attempts the user reported or the platform exposed; null = unknown. */
  attemptCount: z.number().int().min(0).nullable(),
  /** Active seconds (tracker estimate or manual entry); null = unknown. */
  activeSeconds: z.number().int().min(0).nullable(),

  timeComplexity: nullableText,
  spaceComplexity: nullableText,

  notes: LearningNotesSchema,
  revisionStatus: z.enum(REVISION_STATUSES),
  provenance: z.partialRecord(z.enum(TRACKED_FIELDS), ProvenanceSchema),

  attemptedAt: isoDate.nullable(),
  solvedAt: isoDate.nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,

  sync: SyncInfoSchema,
});
export type Question = z.infer<typeof QuestionSchema>;

/**
 * A stored solution. Solutions are append-only: editing code creates a new
 * `revision` record, so the originally submitted code is never modified
 * (PRD §5.1).
 */
export const SOLUTION_ORIGINS = ['submitted', 'revision', 'optimized', 'ai_generated'] as const;
export const SolutionSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  language: z.string().min(1),
  code: z.string(),
  origin: z.enum(SOLUTION_ORIGINS),
  author: z.enum(['user', 'ai']),
  provenance: ProvenanceSchema,
  submittedAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type Solution = z.infer<typeof SolutionSchema>;
export type SolutionOrigin = Solution['origin'];

export const SOLUTION_ORIGIN_LABELS: Record<SolutionOrigin, string> = {
  submitted: 'Original submission',
  revision: 'Later revision',
  optimized: 'Optimized version',
  ai_generated: 'AI-generated',
};

/** One recorded attempt (Phase 2 adapters; never fabricated). */
export const AttemptSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  attemptNumber: z.number().int().min(1),
  status: z.enum(SUBMISSION_STATUSES),
  language: nullableText,
  code: nullableText,
  activeSeconds: z.number().int().min(0).nullable(),
  provenance: ProvenanceSchema,
  submittedAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type Attempt = z.infer<typeof AttemptSchema>;

/** A contiguous stretch of time on one question page (Phase 2 tracker). */
export const ActivitySessionSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  platformId: PlatformIdSchema,
  startedAt: isoDate,
  endedAt: isoDate.nullable(),
  activeSeconds: z.number().int().min(0),
  elapsedSeconds: z.number().int().min(0),
});
export type ActivitySession = z.infer<typeof ActivitySessionSchema>;

/** A queued GitHub write (Phase 3). */
export const SyncJobSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  state: z.enum(['queued', 'running', 'failed', 'done']),
  tries: z.number().int().min(0),
  nextRunAt: isoDate,
  lastError: nullableText,
  createdAt: isoDate,
});
export type SyncJob = z.infer<typeof SyncJobSchema>;

export const SettingSchema = z.object({ key: z.string().min(1), value: z.unknown() });
export type Setting = z.infer<typeof SettingSchema>;

export function emptyNotes(): LearningNotes {
  return { approach: null, mistakes: null, learned: null, general: null };
}

export function localOnlySync(): SyncInfo {
  return { state: 'local_only', remotePath: null, lastSyncedAt: null, lastError: null };
}
