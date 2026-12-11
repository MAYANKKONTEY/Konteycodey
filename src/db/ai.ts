import type { AiResult } from '../core/ai';
import { newId } from '../core/identity';
import { db } from './database';

export async function saveAiResult(r: Omit<AiResult, 'id' | 'createdAt'>, now = new Date()): Promise<AiResult> {
  const row: AiResult = { ...r, id: newId(), createdAt: now.toISOString() };
  await db.aiResults.add(row);
  return row;
}

export async function deleteAiResult(id: string): Promise<void> {
  await db.aiResults.delete(id);
}

/** Newest first. */
export async function listAiResults(questionId: string | null): Promise<AiResult[]> {
  const rows =
    questionId === null ? await db.aiResults.filter((r) => r.questionId === null).toArray() : await db.aiResults.where('questionId').equals(questionId).toArray();
  // Answers stored before 0.4 have no provider: they all came from Claude.
  return rows.map((r) => (r.provider ? r : { ...r, provider: 'anthropic' as const })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
