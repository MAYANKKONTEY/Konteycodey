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

/** Version of the Question record shape (unchanged since v1). */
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
  'concepts',
] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

const isoDate = z.iso.datetime({ offset: false });
const nullableText = z.string().nullable();

/** Personal learning notes (PRD §5.3), in the order the prompts are asked. All optional, all Markdown. */
export const NOTE_FIELDS = ['problem', 'initialApproach', 'mistakes', 'whyFailed', 'approach', 'explanation', 'learned', 'general'] as const;
export type NoteField = (typeof NOTE_FIELDS)[number];

export const NOTE_PROMPTS: Record<NoteField, { label: string; hint: string | null }> = {
  problem: { label: 'What was the problem?', hint: 'In your own words.' },
  initialApproach: { label: 'What was my initial approach?', hint: null },
  mistakes: { label: 'What did I get wrong?', hint: null },
  whyFailed: { label: 'Why did my first approach fail?', hint: null },
  approach: { label: 'What is the correct approach?', hint: null },
  explanation: { label: 'My explanation', hint: 'Explain the solution as if teaching someone else.' },
  learned: { label: 'What did I learn?', hint: null },
  general: { label: 'Other notes', hint: null },
};

/** "Can I solve this again without help?" */
export const SOLVE_AGAIN = ['yes', 'with_hints', 'not_yet'] as const;
export type SolveAgain = (typeof SOLVE_AGAIN)[number];
export const SOLVE_AGAIN_LABELS: Record<SolveAgain, string> = {
  yes: 'Yes, on my own',
  with_hints: 'Only with hints',
  not_yet: 'Not yet',
};

export const LearningNotesSchema = z.object({
  // Added in database v3; older records read as null.
  problem: nullableText.default(null),
  initialApproach: nullableText.default(null),
  mistakes: nullableText,
  whyFailed: nullableText.default(null),
  approach: nullableText,
  explanation: nullableText.default(null),
  learned: nullableText,
  general: nullableText,
  canSolveAgain: z.enum(SOLVE_AGAIN).nullable().default(null),
});
export type LearningNotes = z.infer<typeof LearningNotesSchema>;

/**
 * One part of a multi-part assignment (PRD §2: "capture them as separate
 * records linked to the same assignment"). Parts are linked by platform and
 * assignment title.
 */
export const AssignmentSchema = z.object({
  title: z.string().min(1).max(300),
  /** e.g. "Part 2" or "Section B"; null when not given. */
  part: nullableText,
});
export type Assignment = z.infer<typeof AssignmentSchema>;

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
  /** Related concepts the user applied (e.g. "Kadane's algorithm"); added in database v3. */
  concepts: z.array(z.string().min(1)).default([]),
  /** Set when this question is one part of a larger assignment; added in database v3. */
  assignment: AssignmentSchema.nullable().default(null),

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

/** One recorded attempt (tracker, platform import or manual entry; never fabricated). */
export const AttemptSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  attemptNumber: z.number().int().min(1),
  status: z.enum(SUBMISSION_STATUSES),
  language: nullableText,
  code: nullableText,
  activeSeconds: z.number().int().min(0).nullable(),
  provenance: ProvenanceSchema,
  /** The platform's own submission ID, when known (makes imports idempotent). */
  externalId: nullableText.default(null),
  /** The platform's verdict text, verbatim (e.g. Codeforces `WRONG_ANSWER`). */
  platformVerdict: nullableText.default(null),
  /** Runtime and memory the platform reported for this submission, if any. */
  runtimeMs: z.number().int().min(0).nullable().default(null),
  memoryKb: z.number().int().min(0).nullable().default(null),
  submittedAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type Attempt = z.infer<typeof AttemptSchema>;

/**
 * A contiguous stretch of time on one question page (PRD §6).
 *
 * Sessions are keyed by `pageKey` (the same identity as a question's
 * `dedupeKey`) so time spent before a question is saved is not lost: when
 * the question is saved, matching sessions are linked to it.
 */
export const ActivitySessionSchema = z.object({
  id: z.string().min(1),
  pageKey: z.string().min(1),
  questionId: nullableText,
  platformId: PlatformIdSchema,
  url: nullableText,
  title: nullableText,
  startedAt: isoDate,
  lastSeenAt: isoDate,
  endedAt: isoDate.nullable(),
  /** Seconds the page was visible, focused and recently used. An estimate. */
  activeSeconds: z.number().int().min(0),
  /** Wall-clock seconds the page was open. */
  elapsedSeconds: z.number().int().min(0),
  /** `auto` = question page detected from the URL; `manual` = started from the popup. */
  trigger: z.enum(['auto', 'manual']),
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
  return {
    problem: null,
    initialApproach: null,
    mistakes: null,
    whyFailed: null,
    approach: null,
    explanation: null,
    learned: null,
    general: null,
    canSolveAgain: null,
  };
}

export function localOnlySync(): SyncInfo {
  return { state: 'local_only', remotePath: null, lastSyncedAt: null, lastError: null };
}

// ---------------------------------------------------------------------------
// Schema v2 (Phase 2–7): history, reviews, capture drafts, GitHub records.
// ---------------------------------------------------------------------------

export const QUESTION_EVENT_KINDS = [
  'created',
  'imported',
  'status_changed',
  'revision_status_changed',
  'solution_added',
  'notes_updated',
  'details_updated',
  'attempt_recorded',
  'reviewed',
] as const;
export type QuestionEventKind = (typeof QUESTION_EVENT_KINDS)[number];

/** Append-only history of a question (synced as `history.json`). */
export const QuestionEventSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  at: isoDate,
  kind: z.enum(QUESTION_EVENT_KINDS),
  from: nullableText,
  to: nullableText,
  /** `import` when a platform import caused the change (not practice on that day). */
  via: z.enum(['import']).nullable().default(null),
});
export type QuestionEvent = z.infer<typeof QuestionEventSchema>;

export const REVIEW_OUTCOMES = ['again', 'hard', 'good', 'easy'] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];

/** One spaced-repetition review (PRD §10 feature 4). */
export const ReviewSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  reviewedAt: isoDate,
  outcome: z.enum(REVIEW_OUTCOMES),
});
export type Review = z.infer<typeof ReviewSchema>;

/**
 * Data captured from a page or an import, waiting for the user's review
 * in the capture form. Nothing becomes a question until the user saves.
 */
/** A submission result read from a platform's public data (src/platforms/submissions.ts). */
export const DetectedSubmissionSchema = z.object({
  externalId: z.string().min(1).max(64),
  status: z.enum(SUBMISSION_STATUSES),
  verdict: z.string().max(100),
  language: nullableText,
  submittedAt: isoDate,
  runtimeMs: z.number().int().min(0).nullable(),
  memoryKb: z.number().int().min(0).nullable(),
});

export const CaptureDraftSchema = z.object({
  id: z.string().min(1),
  createdAt: isoDate,
  url: nullableText,
  title: nullableText,
  code: nullableText,
  language: nullableText,
  /** Which editor library the code was read from, if any. */
  editor: nullableText,
  /** Results konteyCodey verified on the platform for this page; recorded as attempts on save. */
  submissions: z.array(DetectedSubmissionSchema).default([]),
});
export type CaptureDraft = z.infer<typeof CaptureDraftSchema>;

export const COMMIT_KINDS = ['question', 'analytics', 'readme', 'config', 'removal'] as const;

/** A commit konteyCodey made (source B in docs/04-github.md). */
export const GithubCommitSchema = z.object({
  sha: z.string().min(7),
  repo: z.string().min(3),
  branch: z.string().min(1),
  onDefaultBranch: z.boolean(),
  kind: z.enum(COMMIT_KINDS),
  message: z.string(),
  htmlUrl: nullableText,
  committedAt: isoDate,
  questionIds: z.array(z.string()),
  filesAdded: z.array(z.string()),
  filesModified: z.array(z.string()),
  filesRemoved: z.array(z.string()),
  /** Whether GitHub linked the commit author to the signed-in account; null = not checked yet. */
  linkedToAccount: z.boolean().nullable(),
});
export type GithubCommit = z.infer<typeof GithubCommitSchema>;

/** GitHub's own contribution numbers for one year (source A). */
export const ContributionSnapshotSchema = z.object({
  id: z.string().min(1),
  login: z.string().min(1),
  year: z.number().int(),
  fetchedAt: isoDate,
  totalContributions: z.number().int().min(0),
  totalCommitContributions: z.number().int().min(0),
  restrictedContributionsCount: z.number().int().min(0),
  repoCommitContributions: z.number().int().min(0).nullable(),
  days: z.array(z.object({ date: z.string(), count: z.number().int().min(0) })),
});
export type ContributionSnapshot = z.infer<typeof ContributionSnapshotSchema>;

/** A question folder to delete from GitHub (the user chose to remove it there too). */
export const RemoteDeletionSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  remotePath: z.string().min(1),
  title: z.string(),
  platformId: PlatformIdSchema,
  requestedAt: isoDate,
});
export type RemoteDeletion = z.infer<typeof RemoteDeletionSchema>;
