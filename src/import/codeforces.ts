/**
 * Imports a Codeforces user's submission history from the official API:
 * one question per problem, one attempt per judged submission (accepted and
 * failed). Source code is not available from the API, so none is stored.
 * Re-running is safe: attempts are matched by submission ID.
 */
import { dedupeKey } from '../core/identity';
import { guessLanguage, normalizeDifficulty } from '../core/taxonomy';
import { createQuestion, patchQuestion, recordAttempts } from '../db/questions';
import { fetchUserStatus, groupByProblem, mapVerdict, type CodeforcesProblemGroup } from '../platforms/api/codeforces';
import type { FetchLike } from '../platforms/api/http';
import { draftFrom, emptySummary, findByKey, type ImportSummary } from './common';

export function summarizeGroup(g: CodeforcesProblemGroup) {
  const judged = g.submissions.map((s) => ({ s, status: mapVerdict(s.verdict)! }));
  const firstAc = judged.find((x) => x.status === 'accepted');
  const last = judged[judged.length - 1]!;
  return {
    status: firstAc ? ('accepted' as const) : last.status,
    solvedAt: firstAc ? new Date(firstAc.s.creationTimeSeconds * 1000).toISOString() : null,
    attempts: judged.map(({ s, status }) => ({
      status,
      language: guessLanguage(s.programmingLanguage) ?? s.programmingLanguage,
      submittedAt: new Date(s.creationTimeSeconds * 1000).toISOString(),
      externalId: String(s.id),
      platformVerdict: s.verdict ?? null,
      runtimeMs: s.timeConsumedMillis ?? null,
      memoryKb: s.memoryConsumedBytes === undefined ? null : Math.round(s.memoryConsumedBytes / 1024),
      provenance: 'extracted' as const,
    })),
  };
}

export async function importCodeforcesGroups(groups: readonly CodeforcesProblemGroup[], now = new Date()): Promise<ImportSummary> {
  const summary = emptySummary();
  for (const g of groups) {
    try {
      const { status, solvedAt, attempts } = summarizeGroup(g);
      const key = dedupeKey({ platformId: 'codeforces', platformQuestionId: g.platformQuestionId, canonicalUrl: g.url, title: g.name });
      let q = await findByKey(key);
      if (!q) {
        const rating = g.rating === null ? null : String(g.rating);
        q = await createQuestion(
          draftFrom({
            title: g.name,
            url: g.url,
            platformId: 'codeforces',
            platformQuestionId: g.platformQuestionId,
            subject: 'cp',
            topics: g.tags,
            platformDifficulty: rating ?? '',
            difficulty: normalizeDifficulty(rating),
            status,
            attemptCount: attempts.length,
            solvedAt,
            provenance: {
              title: 'extracted',
              url: 'extracted',
              platformQuestionId: 'extracted',
              topics: 'extracted',
              difficulty: 'extracted',
              status: 'extracted',
              attemptCount: 'extracted',
              solvedAt: 'extracted',
              subject: 'suggested',
            },
          }),
          now,
          { importedFrom: 'Codeforces API' },
        );
        summary.questionsAdded++;
      } else if (status === 'accepted' && q.status !== 'accepted') {
        await patchQuestion(q.id, { status: 'accepted', solvedAt }, now, 'import');
        summary.questionsUpdated++;
      }
      const added = await recordAttempts(q.id, attempts, now);
      summary.attemptsAdded += added.length;
      if (added.length > 0) {
        // The platform's count of judged submissions is the attempt count.
        if (q.attemptCount === null || q.attemptCount < attempts.length) {
          await patchQuestion(q.id, { attemptCount: attempts.length }, now, 'import');
        }
      } else summary.skipped++;
    } catch (e) {
      summary.errors.push(`${g.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return summary;
}

export async function importCodeforces(handle: string, fetchImpl: FetchLike, now = new Date()) {
  const subs = await fetchUserStatus(handle, fetchImpl);
  const groups = groupByProblem(subs);
  return { groups: groups.length, submissions: subs.length, summary: await importCodeforcesGroups(groups, now) };
}
