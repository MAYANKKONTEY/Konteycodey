import type { PlatformDefinition } from '../types';
import { pathSegments, stripVolatile } from '../url-utils';

/**
 * Codeforces problem URLs:
 *   /problemset/problem/{contestId}/{index}
 *   /contest/{contestId}/problem/{index}
 *   /gym/{gymId}/problem/{index}
 * Contest and problemset URLs name the same problem, so both map to the
 * problemset URL. The ID follows Codeforces' own convention, e.g. "1915A"
 * (the same contestId+index pair the official API returns).
 */
export const codeforces: PlatformDefinition = {
  id: 'codeforces',
  name: 'Codeforces',
  homepage: 'https://codeforces.com/',
  hosts: ['codeforces.com', 'www.codeforces.com', 'm1.codeforces.com', 'm2.codeforces.com', 'm3.codeforces.com'],
  urlPatternStatus: 'verified',
  analyzeUrl(url) {
    const seg = pathSegments(url);
    let contest: string | undefined;
    let index: string | undefined;
    let gym = false;
    if (seg[0] === 'problemset' && seg[1] === 'problem') [contest, index] = [seg[2], seg[3]];
    else if (seg[0] === 'contest' && seg[2] === 'problem') [contest, index] = [seg[1], seg[3]];
    else if (seg[0] === 'gym' && seg[2] === 'problem') {
      [contest, index] = [seg[1], seg[3]];
      gym = true;
    }
    if (contest && index && /^\d+$/.test(contest) && /^[A-Za-z][A-Za-z0-9]*$/.test(index)) {
      const idx = index.toUpperCase();
      return {
        isQuestionPage: true,
        platformQuestionId: gym ? `gym-${contest}${idx}` : `${contest}${idx}`,
        canonicalUrl: gym
          ? `https://codeforces.com/gym/${contest}/problem/${idx}`
          : `https://codeforces.com/problemset/problem/${contest}/${idx}`,
      };
    }
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: stripVolatile(url, { trailingSlash: false }) };
  },
};
