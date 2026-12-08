import type { Assignment, PlatformId } from './model';

/** Random, collision-resistant record ID (crypto.randomUUID is available in MV3 pages and workers). */
export function newId(): string {
  return crypto.randomUUID();
}

/**
 * Normalizes a title for content-based duplicate matching:
 * Unicode NFKC, case-folded, punctuation removed, whitespace collapsed.
 * "Two  Sum!" and "two sum" compare equal; "Two Sum II" does not.
 */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export interface IdentityInput {
  platformId: PlatformId;
  /** Free-text platform name for `other` (keeps "GeeksforGeeks: Two Sum" distinct from "Other: Two Sum"). */
  platformLabel?: string | null;
  platformQuestionId?: string | null;
  canonicalUrl?: string | null;
  title: string;
}

/**
 * Duplicate-detection key (PRD §8), strongest evidence first:
 *  1. platform + platform question ID
 *  2. canonical URL
 *  3. platform + normalized title (content-based fallback)
 *
 * The key is stored under a unique index, so the database itself rejects a
 * second record for the same question.
 */
/**
 * Key shared by every part of one assignment: same platform (or "other"
 * label) and the same assignment title, compared like question titles.
 */
export function assignmentKey(q: Pick<IdentityInput, 'platformId' | 'platformLabel'> & { assignment: Assignment | null }): string | null {
  if (!q.assignment) return null;
  const scope = q.platformId === 'other' && q.platformLabel?.trim() ? `other:${normalizeTitle(q.platformLabel)}` : q.platformId;
  return `${scope}|${normalizeTitle(q.assignment.title)}`;
}

export function dedupeKey(input: IdentityInput): string {
  const scope =
    input.platformId === 'other' && input.platformLabel?.trim()
      ? `other:${normalizeTitle(input.platformLabel)}`
      : input.platformId;
  const qid = input.platformQuestionId?.trim();
  if (qid) return `${scope}|id|${qid.toLowerCase()}`;
  const url = input.canonicalUrl?.trim();
  if (url) return `url|${url.toLowerCase()}`;
  return `${scope}|title|${normalizeTitle(input.title)}`;
}
