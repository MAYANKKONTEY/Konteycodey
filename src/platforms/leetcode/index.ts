import type { PlatformDefinition } from '../types';
import { pathSegments, stripVolatile } from '../url-utils';

/**
 * LeetCode problem URLs: /problems/{slug}/ plus optional tab suffixes
 * (/description/, /submissions/, /solutions/…), and contest variants
 * /contest/{contest}/problems/{slug}/. The slug is LeetCode's stable
 * `titleSlug`, so it is used as the platform question ID.
 */
export const leetcode: PlatformDefinition = {
  id: 'leetcode',
  name: 'LeetCode',
  homepage: 'https://leetcode.com/',
  hosts: ['leetcode.com', 'www.leetcode.com'],
  urlPatternStatus: 'verified',
  analyzeUrl(url) {
    const seg = pathSegments(url);
    let slug: string | null = null;
    if (seg[0] === 'problems' && seg[1]) slug = seg[1];
    else if (seg[0] === 'contest' && seg[2] === 'problems' && seg[3]) slug = seg[3];
    if (slug) {
      slug = slug.toLowerCase();
      return {
        isQuestionPage: true,
        platformQuestionId: slug,
        canonicalUrl: `https://leetcode.com/problems/${slug}/`,
      };
    }
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: stripVolatile(url, { trailingSlash: true }) };
  },
};
