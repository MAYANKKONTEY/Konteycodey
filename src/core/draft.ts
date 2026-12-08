/**
 * Manual-capture draft → validated records.
 *
 * Pure functions (no I/O) so validation and record construction are unit
 * tested independently of IndexedDB and React.
 */
import { z } from 'zod';
import { detectFromUrl, parseHttpUrl } from '../platforms/registry';
import { dedupeKey, newId } from './identity';
import {
  emptyNotes,
  localOnlySync,
  PlatformIdSchema,
  ProvenanceSchema,
  SCHEMA_VERSION,
  SOLVE_AGAIN,
  TRACKED_FIELDS,
  type LearningNotes,
  type Question,
  type Solution,
} from './model';
import { NORMALIZED_DIFFICULTIES, REVISION_STATUSES, SUBMISSION_STATUSES } from './taxonomy';

const MAX_ACTIVE_MINUTES = 60 * 24 * 7; // one week; anything larger is almost certainly a typo
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const optionalText = z
  .string()
  .transform((s) => s.trim())
  .transform((s) => (s === '' ? null : s));

const cleanList = z
  .array(z.string())
  .transform((xs) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))]);

export const QuestionDraftSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(500, 'Title is too long'),
    url: optionalText.refine((u) => u === null || parseHttpUrl(u) !== null, 'Enter a full http(s) URL'),
    platformId: PlatformIdSchema,
    platformLabel: optionalText,
    platformQuestionId: optionalText,
    description: optionalText,
    subject: z.string().trim().min(1, 'Choose a subject'),
    topics: cleanList,
    subtopic: optionalText,
    questionType: optionalText,
    companyTags: cleanList,
    platformDifficulty: optionalText,
    difficulty: z.enum(NORMALIZED_DIFFICULTIES),
    status: z.enum(SUBMISSION_STATUSES),
    language: optionalText,
    code: z.string(),
    attemptCount: z.number().int('Attempts must be a whole number').min(0).max(10_000).nullable(),
    activeMinutes: z.number().min(0).max(MAX_ACTIVE_MINUTES, 'That is more than a week').nullable(),
    solvedAt: z.iso.datetime({ offset: false }).nullable(),
    timeComplexity: optionalText,
    spaceComplexity: optionalText,
    concepts: cleanList.default([]),
    /** Part of a multi-part assignment: the assignment's title and this part's label. */
    assignmentTitle: optionalText.default(null),
    assignmentPart: optionalText.default(null),
    notes: z.object({
      problem: optionalText.default(null),
      initialApproach: optionalText.default(null),
      mistakes: optionalText,
      whyFailed: optionalText.default(null),
      approach: optionalText,
      explanation: optionalText.default(null),
      learned: optionalText,
      general: optionalText,
      canSolveAgain: z.enum(SOLVE_AGAIN).nullable().default(null),
    }),
    revisionStatus: z.enum(REVISION_STATUSES),
    provenance: z.partialRecord(z.enum(TRACKED_FIELDS), ProvenanceSchema),
  })
  .superRefine((d, ctx) => {
    if (d.code.trim() !== '' && !d.language) {
      ctx.addIssue({ code: 'custom', path: ['language'], message: 'Choose the language of your solution' });
    }
    if (d.status === 'accepted' && d.attemptCount === 0) {
      ctx.addIssue({ code: 'custom', path: ['attemptCount'], message: 'An accepted question needs at least 1 attempt' });
    }
    if (d.solvedAt && d.status !== 'accepted') {
      ctx.addIssue({ code: 'custom', path: ['solvedAt'], message: 'Only accepted questions have a solved date' });
    }
    if (d.assignmentPart && !d.assignmentTitle) {
      ctx.addIssue({ code: 'custom', path: ['assignmentTitle'], message: 'Name the assignment this part belongs to' });
    }
    if (d.assignmentTitle && d.assignmentTitle.length > 300) {
      ctx.addIssue({ code: 'custom', path: ['assignmentTitle'], message: 'Assignment title is too long' });
    }
    if (d.solvedAt && new Date(d.solvedAt).getTime() > Date.now() + CLOCK_SKEW_MS) {
      ctx.addIssue({ code: 'custom', path: ['solvedAt'], message: 'Solved date is in the future' });
    }
  });

export type QuestionDraftInput = z.input<typeof QuestionDraftSchema>;
export type QuestionDraft = z.output<typeof QuestionDraftSchema>;

export type FieldErrors = Partial<Record<string, string>>;

export type DraftResult = { ok: true; draft: QuestionDraft } | { ok: false; errors: FieldErrors };

export function validateDraft(input: QuestionDraftInput): DraftResult {
  const parsed = QuestionDraftSchema.safeParse(input);
  if (parsed.success) return { ok: true, draft: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.') || 'form';
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

/** URL-derived identity for a draft (platform question ID wins when typed by the user). */
export function draftIdentity(d: Pick<QuestionDraft, 'url' | 'platformId' | 'platformLabel' | 'platformQuestionId' | 'title'>) {
  const detection = detectFromUrl(d.url);
  const canonicalUrl = detection?.canonicalUrl ?? null;
  const platformQuestionId = d.platformQuestionId ?? (detection?.platformId === d.platformId ? detection.platformQuestionId : null);
  return {
    canonicalUrl,
    platformQuestionId,
    dedupeKey: dedupeKey({
      platformId: d.platformId,
      platformLabel: d.platformLabel,
      platformQuestionId,
      canonicalUrl,
      title: d.title,
    }),
  };
}

function notesFrom(d: QuestionDraft): LearningNotes {
  return { ...emptyNotes(), ...d.notes };
}

/** Fields shared by create and update. */
function metadataFromDraft(d: QuestionDraft) {
  const identity = draftIdentity(d);
  return {
    dedupeKey: identity.dedupeKey,
    platformId: d.platformId,
    platformLabel: d.platformId === 'other' ? d.platformLabel : null,
    platformQuestionId: identity.platformQuestionId,
    url: d.url,
    canonicalUrl: identity.canonicalUrl,
    title: d.title,
    description: d.description,
    subject: d.subject,
    topics: d.topics,
    subtopic: d.subtopic,
    questionType: d.questionType,
    companyTags: d.companyTags,
    concepts: d.concepts,
    assignment: d.assignmentTitle ? { title: d.assignmentTitle, part: d.assignmentPart } : null,
    platformDifficulty: d.platformDifficulty,
    difficulty: d.difficulty,
    status: d.status,
    attemptCount: d.attemptCount,
    activeSeconds: d.activeMinutes == null ? null : Math.round(d.activeMinutes * 60),
    timeComplexity: d.timeComplexity,
    spaceComplexity: d.spaceComplexity,
    notes: notesFrom(d),
    revisionStatus: d.revisionStatus,
    provenance: d.provenance,
    solvedAt: d.status === 'accepted' ? d.solvedAt : null,
  } satisfies Partial<Question>;
}

export function buildRecords(
  d: QuestionDraft,
  now: Date = new Date(),
  solutionProvenance: Solution['provenance'] = 'manual',
): { question: Question; solution: Solution | null } {
  const ts = now.toISOString();
  const id = newId();
  const hasCode = d.code.trim() !== '' && d.language !== null;
  const question: Question = {
    id,
    schemaVersion: SCHEMA_VERSION,
    ...metadataFromDraft(d),
    languages: hasCode && d.language ? [d.language] : [],
    attemptedAt: null,
    createdAt: ts,
    updatedAt: ts,
    sync: localOnlySync(),
  };
  const solution: Solution | null =
    hasCode && d.language
      ? {
          id: newId(),
          questionId: id,
          language: d.language,
          // Stored byte-for-byte as entered: never trimmed or reformatted (PRD §5.1).
          code: d.code,
          origin: 'submitted',
          author: 'user',
          provenance: solutionProvenance,
          submittedAt: question.solvedAt,
          createdAt: ts,
        }
      : null;
  return { question, solution };
}

/** Applies an edited draft to an existing question; code is never touched here. */
export function applyDraft(existing: Question, d: QuestionDraft, now: Date = new Date()): Question {
  return {
    ...existing,
    ...metadataFromDraft(d),
    updatedAt: now.toISOString(),
    // Editing local metadata makes a synced record pending again (Phase 3).
    sync: existing.sync.state === 'synced' ? { ...existing.sync, state: 'pending' } : existing.sync,
  };
}

/** Draft pre-filled from an existing question (for the edit form). */
export function draftFromQuestion(q: Question): QuestionDraftInput {
  return {
    title: q.title,
    url: q.url ?? '',
    platformId: q.platformId,
    platformLabel: q.platformLabel ?? '',
    platformQuestionId: q.platformQuestionId ?? '',
    description: q.description ?? '',
    subject: q.subject,
    topics: q.topics,
    subtopic: q.subtopic ?? '',
    questionType: q.questionType ?? '',
    companyTags: q.companyTags,
    concepts: q.concepts ?? [],
    assignmentTitle: q.assignment?.title ?? '',
    assignmentPart: q.assignment?.part ?? '',
    platformDifficulty: q.platformDifficulty ?? '',
    difficulty: q.difficulty,
    status: q.status,
    language: '',
    code: '',
    attemptCount: q.attemptCount,
    activeMinutes: q.activeSeconds == null ? null : Math.round(q.activeSeconds / 60),
    solvedAt: q.solvedAt,
    timeComplexity: q.timeComplexity ?? '',
    spaceComplexity: q.spaceComplexity ?? '',
    notes: {
      problem: q.notes.problem ?? '',
      initialApproach: q.notes.initialApproach ?? '',
      mistakes: q.notes.mistakes ?? '',
      whyFailed: q.notes.whyFailed ?? '',
      approach: q.notes.approach ?? '',
      explanation: q.notes.explanation ?? '',
      learned: q.notes.learned ?? '',
      general: q.notes.general ?? '',
      canSolveAgain: q.notes.canSolveAgain ?? null,
    },
    revisionStatus: q.revisionStatus,
    provenance: q.provenance,
  };
}

export function blankDraft(): QuestionDraftInput {
  return {
    title: '',
    url: '',
    platformId: 'other',
    platformLabel: '',
    platformQuestionId: '',
    description: '',
    subject: '',
    topics: [],
    subtopic: '',
    questionType: '',
    companyTags: [],
    concepts: [],
    assignmentTitle: '',
    assignmentPart: '',
    platformDifficulty: '',
    difficulty: 'unknown',
    status: 'unknown',
    language: '',
    code: '',
    attemptCount: null,
    activeMinutes: null,
    solvedAt: null,
    timeComplexity: '',
    spaceComplexity: '',
    notes: {
      problem: '',
      initialApproach: '',
      mistakes: '',
      whyFailed: '',
      approach: '',
      explanation: '',
      learned: '',
      general: '',
      canSolveAgain: null,
    },
    revisionStatus: 'none',
    provenance: {},
  };
}
