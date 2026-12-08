import type { PlatformId } from '../core/model';

/**
 * Suggests a question title from the browser tab title. Only platforms whose
 * tab titles contain the problem name get a suggestion; the UI marks it as
 * auto-filled so the user confirms it.
 *  - HackerRank: " Solve Me First | HackerRank " (observed on the live site)
 *  - LeetCode:   "Two Sum - LeetCode" (LeetCode blocks automated fetches
 *                from our test environment; re-check in Phase 5)
 * NextWave, CodeChef and Codeforces tab titles are generic or code-only
 * (e.g. CodeChef "Practice Coding Problem"), so no title is suggested.
 */
export function suggestTitleFromTab(platformId: PlatformId, tabTitle: string | null | undefined): string | null {
  const t = tabTitle?.trim();
  if (!t) return null;
  const patterns: Partial<Record<PlatformId, RegExp>> = {
    leetcode: /^(.+?)\s+-\s+LeetCode$/,
    hackerrank: /^(.+?)\s*\|\s*HackerRank$/,
  };
  const m = patterns[platformId]?.exec(t);
  const title = m?.[1]?.trim();
  return title ? title : null;
}
