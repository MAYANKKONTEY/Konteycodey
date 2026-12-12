import Dexie from 'dexie';
import { applyDraft, buildRecords, draftIdentity, type QuestionDraft } from '../core/draft';
import { diffEvents, event } from '../core/history';
import { newId } from '../core/identity';
import type { Attempt, Question, QuestionEvent, Review, ReviewOutcome, Solution, SolutionOrigin } from '../core/model';
import type { SubmissionStatus } from '../core/taxonomy';
import { db } from './database';
import { questionWithUrl } from './lookup';

export class DuplicateQuestionError extends Error {
  constructor(readonly existing: Pick<Question, 'id' | 'title'>) {
    super(`"${existing.title}" is already in your library`);
    this.name = 'DuplicateQuestionError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

function isConstraintError(e: unknown): boolean {
  return e instanceof Dexie.ConstraintError || (e instanceof Error && e.name === 'ConstraintError');
}

/** A synced question becomes pending again when its content changes. */
function markChanged(q: Question): Question['sync'] {
  return q.sync.state === 'synced' ? { ...q.sync, state: 'pending' } : q.sync;
}

/** Looks up an existing question with the same identity as the draft. */
export async function findDuplicate(
  d: Pick<QuestionDraft, 'url' | 'platformId' | 'platformLabel' | 'platformQuestionId' | 'title'>,
  ignoreId?: string,
): Promise<Question | undefined> {
  const { dedupeKey: key, canonicalUrl } = draftIdentity(d);
  // Same key, or the same link saved under another key (one copy has the platform's question ID, the other only the link).
  const existing = (await db.questions.where('dedupeKey').equals(key).first()) ?? (await questionWithUrl(canonicalUrl, d.platformId));
  return existing && existing.id !== ignoreId ? existing : undefined;
}

/**
 * Links tracker sessions recorded for this page to the question and, unless
 * the user typed a time, derives `activeSeconds` from them. Must run inside
 * a transaction that includes `activitySessions` and `questions`.
 */
async function linkSessions(q: Question): Promise<Question> {
  // Pages are keyed like questions; a page whose URL gives no question ID is keyed by its link.
  const keys = [...new Set([q.dedupeKey, ...(q.canonicalUrl ? [`url|${q.canonicalUrl.toLowerCase()}`] : [])])];
  const sessions = await db.activitySessions.where('pageKey').anyOf(keys).toArray();
  const unlinked = sessions.filter((s) => s.questionId !== q.id);
  for (const s of unlinked) await db.activitySessions.update(s.id, { questionId: q.id });
  const linked = await db.activitySessions.where('questionId').equals(q.id).toArray();
  const total = linked.reduce((n, s) => n + s.activeSeconds, 0);
  if (total > 0 && q.provenance.activeSeconds !== 'manual') {
    return { ...q, activeSeconds: total, provenance: { ...q.provenance, activeSeconds: 'derived' } };
  }
  return q;
}

const WRITE_TABLES = () => [db.questions, db.solutions, db.events, db.activitySessions];

export interface CreateOptions {
  /** `imported` records where the question came from (e.g. "Codeforces API"). */
  importedFrom?: string;
  /** Where the solution code came from. Default `manual` (typed or pasted in the form). */
  solutionProvenance?: Solution['provenance'];
}

/** Saves a question and (optionally) its submitted solution atomically. */
export async function createQuestion(d: QuestionDraft, now = new Date(), opts: CreateOptions = {}): Promise<Question> {
  const built = buildRecords(d, now, opts.solutionProvenance);
  let question = built.question;
  const ts = now.toISOString();
  try {
    await db.transaction('rw', WRITE_TABLES(), async () => {
      const dup = await db.questions.where('dedupeKey').equals(question.dedupeKey).first();
      if (dup) throw new DuplicateQuestionError(dup);
      question = await linkSessions(question);
      await db.questions.add(question);
      const events: QuestionEvent[] = [
        opts.importedFrom
          ? event(question.id, 'imported', ts, null, opts.importedFrom, 'import')
          : event(question.id, 'created', ts, null, question.status),
      ];
      if (built.solution) {
        await db.solutions.add(built.solution);
        events.push(event(question.id, 'solution_added', ts, built.solution.language, built.solution.origin));
      }
      await db.events.bulkAdd(events);
    });
  } catch (e) {
    if (e instanceof DuplicateQuestionError) throw e;
    if (isConstraintError(e)) {
      const dup = await db.questions.where('dedupeKey').equals(question.dedupeKey).first();
      if (dup) throw new DuplicateQuestionError(dup);
    }
    throw e;
  }
  return question;
}

/** Updates question metadata. Solutions are untouched. */
export async function updateQuestion(id: string, d: QuestionDraft, now = new Date()): Promise<Question> {
  return db.transaction('rw', WRITE_TABLES(), async () => {
    const existing = await db.questions.get(id);
    if (!existing) throw new NotFoundError('Question');
    let next = applyDraft(existing, d, now);
    const dup = await db.questions.where('dedupeKey').equals(next.dedupeKey).first();
    if (dup && dup.id !== id) throw new DuplicateQuestionError(dup);
    next = await linkSessions(next);
    await db.questions.put(next);
    await db.events.bulkAdd(diffEvents(existing, next, now.toISOString()));
    return next;
  });
}

/** Applies a partial change (e.g. revision status) and records history. */
export async function patchQuestion(
  id: string,
  patch: Partial<Pick<Question, 'revisionStatus' | 'status' | 'solvedAt' | 'notes' | 'attemptCount'>>,
  now = new Date(),
  via: QuestionEvent['via'] = null,
): Promise<Question> {
  return db.transaction('rw', db.questions, db.events, async () => {
    const existing = await db.questions.get(id);
    if (!existing) throw new NotFoundError('Question');
    const ts = now.toISOString();
    const next: Question = { ...existing, ...patch, updatedAt: ts, sync: markChanged(existing) };
    await db.questions.put(next);
    await db.events.bulkAdd(diffEvents(existing, next, ts, via));
    return next;
  });
}

export interface NewSolution {
  language: string;
  code: string;
  origin: Exclude<SolutionOrigin, 'ai_generated'>;
}

/**
 * Appends a solution. Existing solutions are never modified: a corrected or
 * improved version is stored as a new `revision`/`optimized` record.
 */
export async function addSolution(questionId: string, input: NewSolution, now = new Date()): Promise<Solution> {
  if (input.code.trim() === '') throw new Error('Solution code is empty');
  const ts = now.toISOString();
  const solution: Solution = {
    id: newId(),
    questionId,
    language: input.language,
    code: input.code,
    origin: input.origin,
    author: 'user',
    provenance: 'manual',
    submittedAt: input.origin === 'submitted' ? ts : null,
    createdAt: ts,
  };
  await db.transaction('rw', db.questions, db.solutions, db.events, async () => {
    const q = await db.questions.get(questionId);
    if (!q) throw new NotFoundError('Question');
    await db.solutions.add(solution);
    const languages = q.languages.includes(input.language) ? q.languages : [...q.languages, input.language];
    await db.questions.update(questionId, { languages, updatedAt: ts, sync: markChanged(q) });
    await db.events.add(event(questionId, 'solution_added', ts, input.language, input.origin));
  });
  return solution;
}

/**
 * Stores code the AI assistant suggested, at the user's request. It is
 * always marked as AI-written (origin `ai_generated`, author `ai`) and is
 * published to GitHub as `<lang>.ai-<n>.<ext>`, never as the user's own
 * solution. It does not add to the languages the user solved in.
 */
export async function addAiSolution(questionId: string, language: string, code: string, now = new Date()): Promise<Solution> {
  if (code.trim() === '') throw new Error('Solution code is empty');
  const ts = now.toISOString();
  const solution: Solution = {
    id: newId(),
    questionId,
    language,
    code,
    origin: 'ai_generated',
    author: 'ai',
    provenance: 'ai',
    submittedAt: null,
    createdAt: ts,
  };
  await db.transaction('rw', db.questions, db.solutions, db.events, async () => {
    const q = await db.questions.get(questionId);
    if (!q) throw new NotFoundError('Question');
    await db.solutions.add(solution);
    await db.questions.update(questionId, { updatedAt: ts, sync: markChanged(q) });
    await db.events.add(event(questionId, 'solution_added', ts, language, 'ai_generated'));
  });
  return solution;
}

export interface NewAttempt {
  status: SubmissionStatus;
  language: string | null;
  code?: string | null;
  submittedAt: string | null;
  externalId?: string | null;
  platformVerdict?: string | null;
  activeSeconds?: number | null;
  runtimeMs?: number | null;
  memoryKb?: number | null;
  provenance: Attempt['provenance'];
}

export interface RecordAttemptOptions {
  /**
   * `import` keeps the attempts out of practice-day counts (history pulled
   * from a platform). Default: `import` for extracted attempts, otherwise null.
   * Live detection passes null: the user practised today.
   */
  via?: QuestionEvent['via'];
}

/**
 * Appends attempts, skipping any whose `externalId` is already stored, so a
 * platform import can run repeatedly without duplicating history. Attempts
 * are numbered in `submittedAt` order. Returns the attempts that were added.
 */
export async function recordAttempts(
  questionId: string,
  inputs: readonly NewAttempt[],
  now = new Date(),
  opts: RecordAttemptOptions = {},
): Promise<Attempt[]> {
  const ts = now.toISOString();
  return db.transaction('rw', db.questions, db.attempts, db.events, async () => {
    const q = await db.questions.get(questionId);
    if (!q) throw new NotFoundError('Question');
    const existing = await db.attempts.where('questionId').equals(questionId).toArray();
    const known = new Set(existing.map((a) => a.externalId).filter(Boolean));
    const fresh = inputs
      .filter((a) => !a.externalId || !known.has(a.externalId))
      .slice()
      .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
    if (fresh.length === 0) return [];
    let n = existing.reduce((m, a) => Math.max(m, a.attemptNumber), 0);
    const added: Attempt[] = fresh.map((a) => ({
      id: newId(),
      questionId,
      attemptNumber: ++n,
      status: a.status,
      language: a.language,
      code: a.code ?? null,
      activeSeconds: a.activeSeconds ?? null,
      provenance: a.provenance,
      externalId: a.externalId ?? null,
      platformVerdict: a.platformVerdict ?? null,
      runtimeMs: a.runtimeMs ?? null,
      memoryKb: a.memoryKb ?? null,
      submittedAt: a.submittedAt,
      createdAt: ts,
    }));
    await db.attempts.bulkAdd(added);
    // The attempt's own date is in the attempt; this event only records when it was added.
    await db.events.bulkAdd(
      added.map((a) =>
        event(questionId, 'attempt_recorded', ts, String(a.attemptNumber), a.status, opts.via !== undefined ? opts.via : a.provenance === 'extracted' ? 'import' : null),
      ),
    );
    const firstAttempt = [...existing, ...added].map((a) => a.submittedAt).filter((x): x is string => !!x).sort()[0] ?? null;
    await db.questions.update(questionId, {
      attemptedAt: q.attemptedAt ?? firstAttempt,
      updatedAt: ts,
      sync: markChanged(q),
    });
    return added;
  });
}

export function listAttempts(questionId: string): Promise<Attempt[]> {
  return db.attempts.where('questionId').equals(questionId).sortBy('attemptNumber');
}

export function listEvents(questionId: string): Promise<QuestionEvent[]> {
  return db.events.where('questionId').equals(questionId).sortBy('at');
}

/** Records a spaced-repetition review. Does not touch GitHub sync state. */
export async function addReview(questionId: string, outcome: ReviewOutcome, now = new Date()): Promise<Review> {
  const review: Review = { id: newId(), questionId, reviewedAt: now.toISOString(), outcome };
  await db.transaction('rw', db.reviews, db.events, async () => {
    await db.reviews.add(review);
    await db.events.add(event(questionId, 'reviewed', review.reviewedAt, null, outcome));
  });
  return review;
}

export interface DeleteOptions {
  /** Also delete the question's folder from the GitHub repository on the next sync. */
  removeFromGitHub?: boolean;
}

/** Deletes a question and everything that belongs to it. */
export async function deleteQuestion(id: string, opts: DeleteOptions = {}, now = new Date()): Promise<void> {
  await db.transaction(
    'rw',
    [db.questions, db.solutions, db.attempts, db.activitySessions, db.syncJobs, db.events, db.reviews, db.remoteDeletions, db.aiResults],
    async () => {
      const q = await db.questions.get(id);
      if (q && opts.removeFromGitHub && q.sync.remotePath) {
        await db.remoteDeletions.add({
          id: newId(),
          questionId: id,
          remotePath: q.sync.remotePath,
          title: q.title,
          platformId: q.platformId,
          requestedAt: now.toISOString(),
        });
      }
      await Promise.all([
        db.solutions.where('questionId').equals(id).delete(),
        db.attempts.where('questionId').equals(id).delete(),
        // Time stays in activity history, detached from the deleted question.
        db.activitySessions.where('questionId').equals(id).modify({ questionId: null }),
        db.syncJobs.where('questionId').equals(id).delete(),
        db.events.where('questionId').equals(id).delete(),
        db.reviews.where('questionId').equals(id).delete(),
        db.aiResults.where('questionId').equals(id).delete(),
      ]);
      await db.questions.delete(id);
    },
  );
}

export function getQuestion(id: string): Promise<Question | undefined> {
  return db.questions.get(id);
}

export function listQuestions(): Promise<Question[]> {
  return db.questions.toArray();
}

/** Solutions for a question, oldest first (the original submission comes first). */
export async function listSolutions(questionId: string): Promise<Solution[]> {
  const rows = await db.solutions.where('questionId').equals(questionId).toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
