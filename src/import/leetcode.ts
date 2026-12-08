/**
 * Imports a LeetCode user's recent accepted submissions (public profile
 * data, at most the latest 20) and the question details for each.
 * LeetCode does not expose code, failed submissions or full history to
 * anonymous requests, so only the accepted attempt itself is recorded.
 */
import { dedupeKey } from '../core/identity';
import { guessLanguage } from '../core/taxonomy';
import { createQuestion, patchQuestion, recordAttempts } from '../db/questions';
import { sleep, type FetchLike } from '../platforms/api/http';
import { fetchLeetCodeQuestion, fetchRecentAccepted } from '../platforms/api/leetcode';
import { suggestClassification } from '../platforms/metadata';
import { draftFrom, emptySummary, findByKey, type ImportSummary } from './common';

export async function importLeetCode(username: string, fetchImpl: FetchLike, now = new Date(), delayMs = 400): Promise<ImportSummary> {
  const summary = emptySummary();
  const recent = await fetchRecentAccepted(username.trim(), fetchImpl);
  for (const sub of recent) {
    try {
      const url = `https://leetcode.com/problems/${sub.titleSlug}/`;
      const key = dedupeKey({ platformId: 'leetcode', platformQuestionId: sub.titleSlug, canonicalUrl: url, title: sub.title });
      let q = await findByKey(key);
      if (!q) {
        const meta = await fetchLeetCodeQuestion(sub.titleSlug, fetchImpl);
        if (delayMs) await sleep(delayMs);
        const suggestion = meta ? suggestClassification('leetcode', meta) : { subject: 'dsa', difficulty: 'unknown' as const };
        q = await createQuestion(
          draftFrom({
            title: meta?.title ?? sub.title,
            url,
            platformId: 'leetcode',
            platformQuestionId: sub.titleSlug,
            description: meta?.description ?? '',
            subject: suggestion.subject ?? 'dsa',
            topics: meta?.tags ?? [],
            platformDifficulty: meta?.platformDifficulty ?? '',
            difficulty: suggestion.difficulty,
            status: 'accepted',
            solvedAt: sub.submittedAt,
            provenance: {
              title: 'extracted',
              url: 'extracted',
              platformQuestionId: 'extracted',
              ...(meta?.description ? { description: 'extracted' as const } : {}),
              topics: 'extracted',
              difficulty: 'extracted',
              status: 'extracted',
              solvedAt: 'extracted',
              subject: 'suggested',
            },
          }),
          now,
          { importedFrom: 'LeetCode public profile' },
        );
        summary.questionsAdded++;
      } else if (q.status !== 'accepted') {
        await patchQuestion(q.id, { status: 'accepted', solvedAt: sub.submittedAt }, now, 'import');
        summary.questionsUpdated++;
      }
      const added = await recordAttempts(
        q.id,
        [
          {
            status: 'accepted',
            language: guessLanguage(sub.lang) ?? sub.lang,
            submittedAt: sub.submittedAt,
            externalId: sub.id,
            platformVerdict: 'Accepted',
            provenance: 'extracted',
          },
        ],
        now,
      );
      summary.attemptsAdded += added.length;
      if (added.length === 0) summary.skipped++;
    } catch (e) {
      summary.errors.push(`${sub.title}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return summary;
}
