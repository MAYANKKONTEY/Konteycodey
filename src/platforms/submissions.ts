/**
 * Submission-result detection (PRD §3.1 steps 8–11) from the platforms'
 * public data, never from the page's DOM:
 *
 * - Codeforces `user.status` lists every judged submission with verdict,
 *   language, runtime and memory (verified 2026-12-08).
 * - LeetCode `recentAcSubmissionList` lists accepted submissions only
 *   (verified 2026-12-08). Failed LeetCode attempts are not visible.
 * - HackerRank, CodeChef and NextWave: no verified public source, so the
 *   capture form asks you for the result instead.
 *
 * Only submissions made since you opened the question page (minus a short
 * margin) count as "detected"; older history is what Import is for.
 */
import { guessLanguage, type SubmissionStatus } from '../core/taxonomy';
import { fetchUserStatus, groupByProblem, mapVerdict } from './api/codeforces';
import type { FetchLike } from './api/http';
import { fetchRecentAccepted } from './api/leetcode';
import type { Detection } from './registry';

/** How far before the page was opened a submission may be and still count. */
export const DETECTION_MARGIN_MS = 10 * 60_000;
/** Codeforces: newest submissions to fetch per check. */
const CODEFORCES_WINDOW = 20;

export interface DetectedSubmission {
  externalId: string;
  status: SubmissionStatus;
  /** The platform's verdict text, verbatim. */
  verdict: string;
  /** Normalized language ID when recognised, else the platform's label. */
  language: string | null;
  submittedAt: string;
  runtimeMs: number | null;
  memoryKb: number | null;
}

export interface DetectedProblem {
  title: string;
  tags: string[];
  /** Codeforces rating as text, when known. */
  platformDifficulty: string | null;
}

export interface DetectionResult {
  /** Judged submissions for this question since the cut-off, oldest first. */
  submissions: DetectedSubmission[];
  /** A submission is still being judged. */
  judging: boolean;
  problem: DetectedProblem | null;
  /** What the platform can tell (for honest UI copy). */
  coverage: 'all_verdicts' | 'accepted_only';
}

export interface Handles {
  leetcodeUsername: string | null;
  codeforcesHandle: string | null;
}

export type DetectionSupport =
  | { ok: true; coverage: DetectionResult['coverage'] }
  | { ok: false; reason: string };

/** Whether results can be detected for this page with the user's settings. */
export function detectionSupport(d: Detection | null, handles: Handles): DetectionSupport {
  if (!d || !d.isQuestionPage || !d.platformQuestionId) return { ok: false, reason: 'Not a recognised question page.' };
  if (d.platformId === 'codeforces') {
    return handles.codeforcesHandle
      ? { ok: true, coverage: 'all_verdicts' }
      : { ok: false, reason: 'Add your Codeforces handle on the Import page to detect results.' };
  }
  if (d.platformId === 'leetcode') {
    return handles.leetcodeUsername
      ? { ok: true, coverage: 'accepted_only' }
      : { ok: false, reason: 'Add your LeetCode username on the Import page to detect accepted submissions.' };
  }
  return { ok: false, reason: 'This platform has no public result data konteyCodey can verify. You confirm the result when you save.' };
}

export async function detectSubmissions(d: Detection, handles: Handles, since: Date, fetchImpl: FetchLike): Promise<DetectionResult> {
  const support = detectionSupport(d, handles);
  if (!support.ok) throw new Error(support.reason);
  const cutoff = since.getTime() - DETECTION_MARGIN_MS;

  if (d.platformId === 'codeforces') {
    const subs = await fetchUserStatus(handles.codeforcesHandle!, fetchImpl, CODEFORCES_WINDOW);
    const forThis = (id: string) => id.toUpperCase() === d.platformQuestionId!.toUpperCase();
    const judging = subs.some((s) => {
      const contestId = s.problem.contestId ?? s.contestId;
      return (
        contestId !== undefined &&
        mapVerdict(s.verdict) === null &&
        forThis(`${contestId >= 100_000 ? 'gym-' : ''}${contestId}${s.problem.index}`) &&
        s.creationTimeSeconds * 1000 >= cutoff
      );
    });
    const group = groupByProblem(subs).find((g) => forThis(g.platformQuestionId));
    const recent = (group?.submissions ?? []).filter((s) => s.creationTimeSeconds * 1000 >= cutoff);
    return {
      coverage: 'all_verdicts',
      judging,
      problem: group ? { title: group.name, tags: group.tags, platformDifficulty: group.rating === null ? null : String(group.rating) } : null,
      submissions: recent.map((s) => ({
        externalId: String(s.id),
        status: mapVerdict(s.verdict)!,
        verdict: s.verdict ?? 'UNKNOWN',
        language: guessLanguage(s.programmingLanguage) ?? s.programmingLanguage,
        submittedAt: new Date(s.creationTimeSeconds * 1000).toISOString(),
        runtimeMs: s.timeConsumedMillis ?? null,
        memoryKb: s.memoryConsumedBytes === undefined ? null : Math.round(s.memoryConsumedBytes / 1024),
      })),
    };
  }

  // LeetCode: accepted submissions only.
  const recent = await fetchRecentAccepted(handles.leetcodeUsername!, fetchImpl);
  const mine = recent
    .filter((s) => s.titleSlug === d.platformQuestionId && new Date(s.submittedAt).getTime() >= cutoff)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  return {
    coverage: 'accepted_only',
    judging: false,
    problem: mine[0] ? { title: mine[0].title, tags: [], platformDifficulty: null } : null,
    submissions: mine.map((s) => ({
      externalId: s.id,
      status: 'accepted',
      verdict: 'Accepted',
      language: s.lang ? (guessLanguage(s.lang) ?? s.lang) : null,
      submittedAt: s.submittedAt,
      runtimeMs: null,
      memoryKb: null,
    })),
  };
}

/** The result to show: the latest judged submission, if any. */
export function latestResult(r: DetectionResult): DetectedSubmission | null {
  return r.submissions[r.submissions.length - 1] ?? null;
}

/** First accepted submission's time, for `solvedAt`. */
export function firstAcceptedAt(r: DetectionResult): string | null {
  return r.submissions.find((s) => s.status === 'accepted')?.submittedAt ?? null;
}
