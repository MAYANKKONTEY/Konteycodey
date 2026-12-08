/**
 * Origins konteyCodey may run on. Used for the manifest's host permissions
 * and for content-script matches, so the two can never drift apart.
 */
export const PLATFORM_HOST_PERMISSIONS = [
  'https://learning.ccbp.in/*',
  'https://leetcode.com/*',
  'https://www.hackerrank.com/*',
  'https://www.codechef.com/*',
  'https://codeforces.com/*',
];

/** Requested only when the user connects GitHub (optional permissions). */
export const GITHUB_HOST_PERMISSIONS = ['https://api.github.com/*', 'https://github.com/*'];
