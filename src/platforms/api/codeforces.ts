/**
 * Codeforces official API (https://codeforces.com/apiHelp).
 * `user.status?handle=` returns a user's submissions, newest first, with
 * verdict, language, time and the problem's name, rating and tags.
 * Verified 2026-12-08. Fixture: tests/fixtures/codeforces-user-status.json.
 * `user.info` and `user.rating` answer anonymously; an unknown handle gives
 * HTTP 400 with `status: FAILED` and a comment. Verified 2026-12-09.
 * Fixtures: tests/fixtures/codeforces-user-info.json, codeforces-user-rating.json.
 * Codeforces asks for at most one request every two seconds.
 */
import { z } from 'zod';
import type { CodeforcesProfile, RatingChange } from '../../core/platform-stats';
import type { SubmissionStatus } from '../../core/taxonomy';
import { getJson, PlatformApiError, sleep, type FetchLike } from './http';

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

// ---------------------------------------------------------------------------
// Profile stats (Platform stats page). user.info also returns names, city,
// organisation and photos; only the rating fields are kept.
// ---------------------------------------------------------------------------

const UserInfo = z.object({
  handle: z.string(),
  rating: z.number().int().optional(),
  maxRating: z.number().int().optional(),
  rank: z.string().optional(),
  maxRank: z.string().optional(),
});
const InfoResponse = z.object({ status: z.string(), comment: z.string().optional(), result: z.array(UserInfo).optional() });
const RatingChangeSchema = z.object({
  contestId: z.number().int(),
  contestName: z.string(),
  rank: z.number().int(),
  ratingUpdateTimeSeconds: z.number().int(),
  oldRating: z.number().int(),
  newRating: z.number().int(),
});
const RatingResponse = z.object({ status: z.string(), comment: z.string().optional(), result: z.array(RatingChangeSchema).optional() });

function okResult<T>(parsed: { success: true; data: { status: string; comment?: string; result?: T } } | { success: false }): T {
  if (!parsed.success) throw new PlatformApiError('Unexpected response from Codeforces');
  if (parsed.data.status !== 'OK' || !parsed.data.result) throw new PlatformApiError(parsed.data.comment ?? 'Codeforces returned an error');
  return parsed.data.result;
}

export function parseCodeforcesProfile(infoJson: unknown, ratingJson: unknown): CodeforcesProfile {
  const [user] = okResult(InfoResponse.safeParse(infoJson));
  if (!user) throw new PlatformApiError('Codeforces returned no user');
  const history: RatingChange[] = okResult(RatingResponse.safeParse(ratingJson))
    .map((r) => ({
      contestId: r.contestId,
      contestName: r.contestName,
      at: new Date(r.ratingUpdateTimeSeconds * 1000).toISOString(),
      rank: r.rank,
      oldRating: r.oldRating,
      newRating: r.newRating,
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
  return {
    kind: 'codeforces',
    handle: user.handle,
    rating: user.rating ?? null,
    maxRating: user.maxRating ?? null,
    rank: user.rank ?? null,
    maxRank: user.maxRank ?? null,
    history,
  };
}

export async function fetchCodeforcesProfile(handle: string, fetchImpl: FetchLike, pause = sleep): Promise<CodeforcesProfile> {
  const h = encodeURIComponent(handle.trim());
  try {
    const info = await getJson(fetchImpl, `https://codeforces.com/api/user.info?handles=${h}`);
    await pause(2000); // Codeforces' limit: one request every two seconds.
    const rating = await getJson(fetchImpl, `https://codeforces.com/api/user.rating?handle=${h}`);
    return parseCodeforcesProfile(info, rating);
  } catch (e) {
    if (e instanceof PlatformApiError && e.status === 400) throw new PlatformApiError(`Codeforces could not find the handle “${handle.trim()}”.`, 400);
    throw e;
  }
}
