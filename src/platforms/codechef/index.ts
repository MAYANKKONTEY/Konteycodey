import type { PlatformDefinition } from '../types';
import { pathSegments, stripVolatile } from '../url-utils';

/**
 * CodeChef problem URLs: /problems/{CODE} and /{CONTEST}/problems/{CODE}.
 * Problem codes are upper-case alphanumerics and are unique site-wide.
 */
export const codechef: PlatformDefinition = {
  id: 'codechef',
  name: 'CodeChef',
  homepage: 'https://www.codechef.com/',
  hosts: ['www.codechef.com', 'codechef.com'],
  urlPatternStatus: 'verified',
  analyzeUrl(url) {
    const seg = pathSegments(url);
    let code: string | undefined;
    if (seg[0] === 'problems' && seg[1]) code = seg[1];
    else if (seg[1] === 'problems' && seg[2]) code = seg[2];
    if (code && /^[A-Za-z0-9_]+$/.test(code)) {
      code = code.toUpperCase();
      return {
        isQuestionPage: true,
        platformQuestionId: code,
        canonicalUrl: `https://www.codechef.com/problems/${code}`,
      };
    }
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: stripVolatile(url, { trailingSlash: false }) };
  },
};
