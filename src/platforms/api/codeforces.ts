/**
 * Codeforces official API (https://codeforces.com/apiHelp).
 * `user.status?handle=` returns a user's submissions, newest first, with
 * verdict, language, time and the problem's name, rating and tags.
 * Verified 2026-12-08. Fixture: tests/fixtures/codeforces-user-status.json.
 * Codeforces asks for at most one request every two seconds.
 */
import { z } from 'zod';
import type { SubmissionStatus } from '../../core/taxonomy';
import { getJson, PlatformApiError, type FetchLike } from './http';

const Submission = z.object({
  id: z.number(),
  contestId: z.number().optional(),
  creationTimeSeconds: z.number(),
  problem: z.object({
    contestId: z.number().optional(),
    problemsetName: z.string().optional(),
    index: z.string(),
    name: z.string(),
    rating: z.number().optional(),
    tags: z.array(z.string()).default([]),
  }),
  programmingLanguage: z.string(),
  verdict: z.string().optional(),
  timeConsumedMillis: z.number().optional(),
  memoryConsumedBytes: z.number().optional(),
});
export type CodeforcesSubmission = z.infer<typeof Submission>;

const Response = z.object({
  status: z.string(),
  comment: z.string().optional(),
  result: z.array(Submission).optional(),
});

export function parseUserStatus(json: unknown): CodeforcesSubmission[] {
  const parsed = Response.safeParse(json);
  if (!parsed.success) throw new PlatformApiError('Unexpected response from Codeforces');
  if (parsed.data.status !== 'OK') throw new PlatformApiError(parsed.data.comment ?? 'Codeforces returned an error');
  return parsed.data.result ?? [];
}

/** `count` limits the result to the newest submissions (used for live result checks). */
export async function fetchUserStatus(handle: string, fetchImpl: FetchLike, count?: number): Promise<CodeforcesSubmission[]> {
  const url =
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle.trim())}` + (count ? `&from=1&count=${Math.max(1, Math.floor(count))}` : '');
  try {
    return parseUserStatus(await getJson(fetchImpl, url));
  } catch (e) {
    // Codeforces reports "handle not found" with HTTP 400 and a JSON body.
    if (e instanceof PlatformApiError && e.status === 400) throw new PlatformApiError(`Codeforces could not find the handle “${handle}”.`, 400);
    throw e;
  }
}

/** Codeforces verdicts → normalized statuses. Unlisted verdicts stay visible verbatim as `platformVerdict`. */
export function mapVerdict(verdict: string | undefined): SubmissionStatus | null {
  switch (verdict) {
    case 'OK':
      return 'accepted';
    case 'PARTIAL':
      return 'partially_accepted';
    case 'WRONG_ANSWER':
    case 'PRESENTATION_ERROR':
      return 'wrong_answer';
    case 'TIME_LIMIT_EXCEEDED':
    case 'IDLENESS_LIMIT_EXCEEDED':
      return 'time_limit_exceeded';
    case 'MEMORY_LIMIT_EXCEEDED':
      return 'memory_limit_exceeded';
    case 'RUNTIME_ERROR':
      return 'runtime_error';
    case 'COMPILATION_ERROR':
      return 'compilation_error';
    case undefined:
    case 'TESTING':
      return null; // still being judged: not an attempt result yet
    default:
      return 'attempted';
  }
}

export interface CodeforcesProblemGroup {
  /** Codeforces-style ID: "1915A", or "gym-104114B" for gym problems. */
  platformQuestionId: string;
  url: string;
  name: string;
  rating: number | null;
  tags: string[];
  /** Judged submissions, oldest first. */
  submissions: CodeforcesSubmission[];
}

/** Gym contests have IDs ≥ 100000 on Codeforces. */
const GYM_MIN_ID = 100_000;

export function groupByProblem(subs: readonly CodeforcesSubmission[]): CodeforcesProblemGroup[] {
  const groups = new Map<string, CodeforcesProblemGroup>();
  for (const s of subs) {
    const contestId = s.problem.contestId ?? s.contestId;
    if (contestId === undefined || mapVerdict(s.verdict) === null) continue; // problemset-only or still testing
    const index = s.problem.index.toUpperCase();
    const gym = contestId >= GYM_MIN_ID;
    const id = gym ? `gym-${contestId}${index}` : `${contestId}${index}`;
    let g = groups.get(id);
    if (!g) {
      g = {
        platformQuestionId: id,
        url: gym ? `https://codeforces.com/gym/${contestId}/problem/${index}` : `https://codeforces.com/problemset/problem/${contestId}/${index}`,
        name: s.problem.name,
        rating: s.problem.rating ?? null,
        tags: s.problem.tags,
        submissions: [],
      };
      groups.set(id, g);
    }
    g.submissions.push(s);
  }
  for (const g of groups.values()) g.submissions.sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds);
  return [...groups.values()];
}
