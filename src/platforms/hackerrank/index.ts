import type { PlatformDefinition } from '../types';
import { pathSegments, stripVolatile } from '../url-utils';

/**
 * HackerRank challenge URLs: /challenges/{slug}/problem (plus other tabs)
 * and contest variants /contests/{contest}/challenges/{slug}. The slug is
 * the challenge identifier.
 */
export const hackerrank: PlatformDefinition = {
  id: 'hackerrank',
  name: 'HackerRank',
  homepage: 'https://www.hackerrank.com/',
  hosts: ['www.hackerrank.com', 'hackerrank.com'],
  urlPatternStatus: 'verified',
  analyzeUrl(url) {
    const seg = pathSegments(url);
    let slug: string | undefined;
    if (seg[0] === 'challenges' && seg[1]) slug = seg[1];
    else if (seg[0] === 'contests' && seg[2] === 'challenges' && seg[3]) slug = seg[3];
    if (slug) {
      slug = slug.toLowerCase();
      return {
        isQuestionPage: true,
        platformQuestionId: slug,
        canonicalUrl: `https://www.hackerrank.com/challenges/${slug}/problem`,
      };
    }
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: stripVolatile(url, { trailingSlash: false }) };
  },
};
