/**
 * Question details from the platforms' public endpoints, used to pre-fill
 * the capture form. Every value is shown to the user as "extracted" and can
 * be edited before saving. NextWave and Codeforces have no single-question
 * endpoint wired up (see docs/01-feasibility.md), so they return null.
 */
import { normalizeDifficulty, type NormalizedDifficulty } from '../core/taxonomy';
import type { Detection } from './registry';
import type { ExtractedQuestion } from './types';
import { fetchCodeChefProblem } from './api/codechef';
import { fetchHackerRankChallenge } from './api/hackerrank';
import type { FetchLike } from './api/http';
import { fetchLeetCodeQuestion } from './api/leetcode';

export function supportsMetadata(d: Detection | null): boolean {
  return !!d && d.isQuestionPage && !!d.platformQuestionId && ['leetcode', 'hackerrank', 'codechef'].includes(d.platformId);
}

export async function fetchMetadata(d: Detection, pageUrl: string, fetchImpl: FetchLike): Promise<ExtractedQuestion | null> {
  if (!supportsMetadata(d) || !d.platformQuestionId) return null;
  const url = new URL(pageUrl);
  switch (d.platformId) {
    case 'leetcode':
      return fetchLeetCodeQuestion(d.platformQuestionId, fetchImpl);
    case 'hackerrank':
      return fetchHackerRankChallenge(url, d.platformQuestionId, fetchImpl);
    case 'codechef':
      return fetchCodeChefProblem(url, d.platformQuestionId, fetchImpl);
    default:
      return null;
  }
}

export interface ClassificationSuggestion {
  subject: string | null;
  difficulty: NormalizedDifficulty;
}

const SQL_HINTS = /\b(database|sql|mysql|joins?|select)\b/i;
const WEB_HINTS = /\b(javascript|html|css|react|dom)\b/i;

/**
 * Suggests a subject from the platform's own tags/category. Only clear
 * signals produce a suggestion; everything else is left for the user.
 */
export function suggestClassification(platformId: string, q: Pick<ExtractedQuestion, 'tags' | 'category' | 'platformDifficulty'>): ClassificationSuggestion {
  const hay = [...q.tags, q.category ?? ''].join(' ');
  let subject: string | null = null;
  if (SQL_HINTS.test(hay)) subject = 'dbms';
  else if (platformId === 'hackerrank' && /\b(python|java|c\+\+|ruby)\b/i.test(q.category ?? '')) subject = 'programming';
  else if (WEB_HINTS.test(hay) && platformId === 'hackerrank') subject = 'web';
  else if (platformId === 'codeforces' || platformId === 'codechef') subject = 'cp';
  else if (platformId === 'leetcode' || /algorithm|data structure/i.test(hay)) subject = 'dsa';
  return { subject, difficulty: normalizeDifficulty(q.platformDifficulty) };
}
