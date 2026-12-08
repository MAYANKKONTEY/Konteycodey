import Dexie from 'dexie';
import { applyDraft, buildRecords, draftIdentity, type QuestionDraft } from '../core/draft';
import { newId } from '../core/identity';
import type { Question, Solution, SolutionOrigin } from '../core/model';
import { db } from './database';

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

/** Looks up an existing question with the same identity as the draft. */
export async function findDuplicate(
  d: Pick<QuestionDraft, 'url' | 'platformId' | 'platformLabel' | 'platformQuestionId' | 'title'>,
  ignoreId?: string,
): Promise<Question | undefined> {
  const key = draftIdentity(d).dedupeKey;
  const existing = await db.questions.where('dedupeKey').equals(key).first();
  return existing && existing.id !== ignoreId ? existing : undefined;
}

/** Saves a manually captured question and (optionally) its submitted solution atomically. */
export async function createQuestion(d: QuestionDraft, now = new Date()): Promise<Question> {
  const { question, solution } = buildRecords(d, now);
  try {
    await db.transaction('rw', db.questions, db.solutions, async () => {
      const dup = await db.questions.where('dedupeKey').equals(question.dedupeKey).first();
      if (dup) throw new DuplicateQuestionError(dup);
      await db.questions.add(question);
      if (solution) await db.solutions.add(solution);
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
  return db.transaction('rw', db.questions, async () => {
    const existing = await db.questions.get(id);
    if (!existing) throw new NotFoundError('Question');
    const next = applyDraft(existing, d, now);
    const dup = await db.questions.where('dedupeKey').equals(next.dedupeKey).first();
    if (dup && dup.id !== id) throw new DuplicateQuestionError(dup);
    await db.questions.put(next);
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
  await db.transaction('rw', db.questions, db.solutions, async () => {
    const q = await db.questions.get(questionId);
    if (!q) throw new NotFoundError('Question');
    await db.solutions.add(solution);
    const languages = q.languages.includes(input.language) ? q.languages : [...q.languages, input.language];
    await db.questions.update(questionId, {
      languages,
      updatedAt: ts,
      sync: q.sync.state === 'synced' ? { ...q.sync, state: 'pending' } : q.sync,
    });
  });
  return solution;
}

/** Deletes a question and everything that belongs to it. */
export async function deleteQuestion(id: string): Promise<void> {
  await db.transaction('rw', [db.questions, db.solutions, db.attempts, db.activitySessions, db.syncJobs], async () => {
    await Promise.all([
      db.solutions.where('questionId').equals(id).delete(),
      db.attempts.where('questionId').equals(id).delete(),
      db.activitySessions.where('questionId').equals(id).delete(),
      db.syncJobs.where('questionId').equals(id).delete(),
    ]);
    await db.questions.delete(id);
  });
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
