import type { PlatformDefinition } from '../types';
import { pathSegments, withoutTracking } from '../url-utils';

/** NextWave question ids are UUIDs (seen on a live coding-practice page, Dec 2026). */
const QUESTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * NextWave / CCBP learning portal (a client-side React app behind a login).
 *
 * Verified against a live coding-practice page (see docs/platforms/nextwave.md):
 * question pages are `/question/{uuid}`. The Description / Editorial /
 * Submissions tabs do not change the URL, so the uuid alone identifies the
 * question. Any other NextWave URL is not treated as a question page, and
 * its canonical URL keeps meaningful query params as before.
 */
export const nextwave: PlatformDefinition = {
  id: 'nextwave',
  name: 'NextWave',
  homepage: 'https://learning.ccbp.in/',
  hosts: ['learning.ccbp.in'],
  urlPatternStatus: 'verified',
  analyzeUrl(url) {
    const seg = pathSegments(url);
    if (seg[0] === 'question' && seg[1] && QUESTION_ID.test(seg[1])) {
      const id = seg[1].toLowerCase();
      return { isQuestionPage: true, platformQuestionId: id, canonicalUrl: `https://learning.ccbp.in/question/${id}` };
    }
    return { isQuestionPage: false, platformQuestionId: null, canonicalUrl: withoutTracking(url) };
  },
};
