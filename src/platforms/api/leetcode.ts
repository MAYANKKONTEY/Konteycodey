/**
 * LeetCode public GraphQL (https://leetcode.com/graphql), queried without
 * cookies. Verified 2026-12-08: `question(titleSlug)` and
 * `recentAcSubmissionList(username, limit)` answer for anonymous requests.
 * Verified 2026-12-09: `allQuestionsCount`, `matchedUser { submitStatsGlobal,
 * profile.ranking }` and `userContestRanking` (null without rated contests);
 * an unknown username gives `matchedUser: null` with an error message.
 * Fixtures: tests/fixtures/leetcode-*.json.
 */
import { z } from 'zod';
import { htmlToText } from '../../core/html';
import type { LeetCodeProfile } from '../../core/platform-stats';
import type { ExtractedQuestion } from '../types';
import { getJson, PlatformApiError, type FetchLike } from './http';

const ENDPOINT = 'https://leetcode.com/graphql';

const QUESTION_QUERY = `query konteyCodeyQuestion($titleSlug: String!) {
  question(titleSlug: $titleSlug) { questionFrontendId title titleSlug difficulty isPaidOnly content topicTags { name slug } }
}`;

const RECENT_AC_QUERY = `query konteyCodeyRecentAc($username: String!, $limit: Int!) {
  recentAcSubmissionList(username: $username, limit: $limit) { id title titleSlug timestamp lang }
}`;

const QuestionResponse = z.object({
  data: z.object({
    question: z
      .object({
        questionFrontendId: z.string().nullable().optional(),
        title: z.string(),
        titleSlug: z.string(),
        difficulty: z.string().nullable(),
        isPaidOnly: z.boolean().nullable().optional(),
        content: z.string().nullable(),
        topicTags: z.array(z.object({ name: z.string(), slug: z.string() })).nullable(),
      })
      .nullable(),
  }),
});

export function parseLeetCodeQuestion(json: unknown): ExtractedQuestion | null {
  const parsed = QuestionResponse.safeParse(json);
  if (!parsed.success) throw new PlatformApiError('Unexpected response from LeetCode');
  const q = parsed.data.data.question;
  if (!q) return null;
  return {
    title: q.title,
    platformQuestionId: q.titleSlug,
    description: htmlToText(q.content),
    platformDifficulty: q.difficulty,
    tags: (q.topicTags ?? []).map((t) => t.name),
    category: null,
    locked: q.isPaidOnly ?? false,
    source: 'LeetCode public GraphQL',
  };
}

async function graphql(fetchImpl: FetchLike, query: string, variables: Record<string, unknown>): Promise<unknown> {
  return getJson(fetchImpl, ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
}

export async function fetchLeetCodeQuestion(slug: string, fetchImpl: FetchLike): Promise<ExtractedQuestion | null> {
  return parseLeetCodeQuestion(await graphql(fetchImpl, QUESTION_QUERY, { titleSlug: slug }));
}

export interface LeetCodeAcceptedSubmission {
  id: string;
  title: string;
  titleSlug: string;
  /** ISO time of the accepted submission. */
  submittedAt: string;
  lang: string | null;
}

const RecentAcResponse = z.object({
  data: z
    .object({
      recentAcSubmissionList: z
        .array(
          z.object({
            id: z.string(),
            title: z.string(),
            titleSlug: z.string(),
            timestamp: z.string(),
            lang: z.string().nullable().optional(),
          }),
        )
        .nullable(),
    })
    .nullable(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

export function parseRecentAccepted(json: unknown): LeetCodeAcceptedSubmission[] {
  const parsed = RecentAcResponse.safeParse(json);
  if (!parsed.success) throw new PlatformApiError('Unexpected response from LeetCode');
  if (parsed.data.errors?.length) throw new PlatformApiError(parsed.data.errors[0]!.message);
  const list = parsed.data.data?.recentAcSubmissionList;
  if (!list) throw new PlatformApiError('LeetCode did not return submissions for that username.');
  return list.map((s) => ({
    id: s.id,
    title: s.title,
    titleSlug: s.titleSlug,
    submittedAt: new Date(Number(s.timestamp) * 1000).toISOString(),
    lang: s.lang ?? null,
  }));
}

/** LeetCode returns at most 20 recent accepted submissions to anonymous callers. */
export async function fetchRecentAccepted(username: string, fetchImpl: FetchLike, limit = 20): Promise<LeetCodeAcceptedSubmission[]> {
  return parseRecentAccepted(await graphql(fetchImpl, RECENT_AC_QUERY, { username, limit: Math.min(Math.max(limit, 1), 20) }));
}

// ---------------------------------------------------------------------------
// Profile stats (Platform stats page)
// ---------------------------------------------------------------------------

const PROFILE_QUERY = `query konteyCodeyProfile($username: String!) {
  allQuestionsCount { difficulty count }
  matchedUser(username: $username) {
    username
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    profile { ranking }
  }
  userContestRanking(username: $username) { attendedContestsCount rating globalRanking topPercentage }
}`;

const Count = z.object({ difficulty: z.string(), count: z.number().int().nonnegative() });
const ProfileResponse = z.object({
  data: z
    .object({
      allQuestionsCount: z.array(Count).nullable().optional(),
      matchedUser: z
        .object({
          username: z.string(),
          submitStatsGlobal: z.object({ acSubmissionNum: z.array(Count) }).nullable().optional(),
          profile: z.object({ ranking: z.number().nullable().optional() }).nullable().optional(),
        })
        .nullable(),
      userContestRanking: z
        .object({
          attendedContestsCount: z.number().int().nonnegative(),
          rating: z.number(),
          globalRanking: z.number().nullable().optional(),
          topPercentage: z.number().nullable().optional(),
        })
        .nullable()
        .optional(),
    })
    .nullable(),
});

/** null when LeetCode has no user with that name. */
export function parseLeetCodeProfile(json: unknown): LeetCodeProfile | null {
  const parsed = ProfileResponse.safeParse(json);
  if (!parsed.success || !parsed.data.data) throw new PlatformApiError('Unexpected response from LeetCode');
  const { allQuestionsCount, matchedUser, userContestRanking } = parsed.data.data;
  if (!matchedUser) return null;
  const totals = new Map((allQuestionsCount ?? []).map((c) => [c.difficulty, c.count]));
  const solved = matchedUser.submitStatsGlobal?.acSubmissionNum ?? [];
  const all = solved.find((c) => c.difficulty === 'All');
  const ranking = matchedUser.profile?.ranking ?? null;
  return {
    kind: 'leetcode',
    username: matchedUser.username,
    solved: all?.count ?? solved.reduce((n, c) => n + c.count, 0),
    totalQuestions: totals.get('All') ?? null,
    byDifficulty: solved
      .filter((c) => c.difficulty !== 'All')
      .map((c) => ({ difficulty: c.difficulty, solved: c.count, total: totals.get(c.difficulty) ?? null })),
    ranking: ranking && ranking > 0 ? ranking : null,
    contest:
      userContestRanking && userContestRanking.attendedContestsCount > 0
        ? {
            rating: Math.round(userContestRanking.rating),
            attended: userContestRanking.attendedContestsCount,
            globalRanking: userContestRanking.globalRanking ?? null,
            topPercentage: userContestRanking.topPercentage ?? null,
          }
        : null,
  };
}

export async function fetchLeetCodeProfile(username: string, fetchImpl: FetchLike): Promise<LeetCodeProfile> {
  const profile = parseLeetCodeProfile(await graphql(fetchImpl, PROFILE_QUERY, { username: username.trim() }));
  if (!profile) throw new PlatformApiError(`LeetCode could not find the user “${username.trim()}”.`, 404);
  return profile;
}
