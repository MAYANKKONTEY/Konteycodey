/**
 * Platform ids, kept free of schema code so the page script can use them
 * without loading the full validation library.
 */
export const PLATFORM_IDS = ['nextwave', 'leetcode', 'hackerrank', 'codechef', 'codeforces', 'other'] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];
