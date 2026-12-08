import type { PlatformDefinition } from '../types';
import { withoutTracking } from '../url-utils';

/**
 * NextWave / CCBP learning portal.
 *
 * The portal is a client-side React app behind a login. Its question-page
 * URL structure has NOT been inspected yet (see docs/01-feasibility.md), so
 * this definition deliberately does not guess a question-ID pattern:
 * - detection is by hostname only;
 * - the canonical URL keeps meaningful query parameters (an SPA may encode
 *   the question ID there) and drops only tracking params and the hash.
 * Phase 2 replaces this with patterns verified against real pages.
 */
export const nextwave: PlatformDefinition = {
  id: 'nextwave',
  name: 'NextWave',
  homepage: 'https://learning.ccbp.in/',
  hosts: ['learning.ccbp.in'],
  urlPatternStatus: 'unverified',
  analyzeUrl(url) {
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: withoutTracking(url) };
  },
};
