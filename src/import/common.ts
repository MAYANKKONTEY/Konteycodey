import { blankDraft, validateDraft, type QuestionDraft, type QuestionDraftInput } from '../core/draft';
import type { Question } from '../core/model';
import { db } from '../db/database';

export function draftFrom(partial: Partial<QuestionDraftInput>): QuestionDraft {
  const r = validateDraft({ ...blankDraft(), ...partial });
  if (!r.ok) throw new Error(`Imported record is invalid: ${Object.entries(r.errors).map(([k, v]) => `${k}: ${v}`).join('; ')}`);
  return r.draft;
}

export function findByKey(key: string): Promise<Question | undefined> {
  return db.questions.where('dedupeKey').equals(key).first();
}

export interface ImportSummary {
  questionsAdded: number;
  questionsUpdated: number;
  attemptsAdded: number;
  skipped: number;
  errors: string[];
}

export const emptySummary = (): ImportSummary => ({ questionsAdded: 0, questionsUpdated: 0, attemptsAdded: 0, skipped: 0, errors: [] });
