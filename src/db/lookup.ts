/**
 * Finding the saved question for a page. A page whose URL gives no question
 * ID is keyed by its link ("url|…"), but the same question may have been
 * saved under its platform ID (typed by hand, imported or restored from a
 * backup). Exact key first, then a saved question with the same link.
 */
import type { Question } from '../core/model';
import { db } from './database';

/**
 * A saved question whose canonical link matches (case-insensitive), or
 * undefined. With `platformId`, only on that platform: a link saved under
 * another platform the user chose on purpose is a different question.
 */
export async function questionWithUrl(canonicalUrl: string | null | undefined, platformId?: string): Promise<Question | undefined> {
  const url = canonicalUrl?.trim().toLowerCase();
  if (!url) return undefined;
  return db.questions.filter((q) => q.canonicalUrl?.toLowerCase() === url && (platformId === undefined || q.platformId === platformId)).first();
}

/** The saved question for a page key or dedupe key. */
export async function questionForKey(key: string): Promise<Question | undefined> {
  const exact = await db.questions.where('dedupeKey').equals(key).first();
  if (exact || !key.startsWith('url|')) return exact;
  return questionWithUrl(key.slice('url|'.length));
}
