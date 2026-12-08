import { dedupeKey } from '../core/identity';
import type { Detection } from './registry';

/**
 * Identity of a question page, shared by the tracker (session key) and the
 * library (dedupe key), so time tracked before saving links up on save.
 */
export function pageKeyFor(detection: Detection): string {
  return dedupeKey({
    platformId: detection.platformId,
    platformQuestionId: detection.platformQuestionId,
    canonicalUrl: detection.canonicalUrl,
    title: '',
  });
}
