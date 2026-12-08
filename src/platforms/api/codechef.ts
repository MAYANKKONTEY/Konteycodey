/**
 * CodeChef problem details: GET /api/contests/{contest}/problems/{code}
 * (contest `PRACTICE` for practice problems). Verified 2026-12-08 without
 * cookies. Fixture: tests/fixtures/codechef-problem-flow001.json.
 */
import { z } from 'zod';
import { htmlToText } from '../../core/html';
import type { ExtractedQuestion } from '../types';
import { getJson, PlatformApiError, type FetchLike } from './http';

const Problem = z.object({
  status: z.string(),
  problem_code: z.string().optional(),
  problem_name: z.string().optional(),
  category_name: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  user_tags: z.array(z.string()).nullable().optional(),
  computed_tags: z.array(z.string()).nullable().optional(),
  difficulty_rating: z.union([z.string(), z.number()]).nullable().optional(),
  problemComponents: z.object({ statement: z.string().nullable().optional() }).nullable().optional(),
});

export function parseCodeChefProblem(json: unknown): ExtractedQuestion | null {
  const parsed = Problem.safeParse(json);
  if (!parsed.success) throw new PlatformApiError('Unexpected response from CodeChef');
  const p = parsed.data;
  if (p.status !== 'success' || !p.problem_name || !p.problem_code) return null;
  const rating = p.difficulty_rating == null ? null : String(p.difficulty_rating).trim();
  return {
    title: p.problem_name,
    platformQuestionId: p.problem_code.toUpperCase(),
    description: p.problemComponents?.statement?.trim() || htmlToText(p.body),
    // CodeChef rates difficulty numerically; "0" or empty means unrated.
    platformDifficulty: rating && rating !== '0' ? rating : null,
    tags: [...new Set([...(p.user_tags ?? []), ...(p.computed_tags ?? [])])],
    category: p.category_name ?? null,
    locked: false,
    source: 'CodeChef API',
  };
}

export function codeChefContest(url: URL): string {
  const seg = url.pathname.split('/').filter(Boolean);
  return seg[1] === 'problems' && seg[0] && seg[0].toLowerCase() !== 'problems' ? seg[0].toUpperCase() : 'PRACTICE';
}

export async function fetchCodeChefProblem(url: URL, code: string, fetchImpl: FetchLike): Promise<ExtractedQuestion | null> {
  const contest = encodeURIComponent(codeChefContest(url));
  return parseCodeChefProblem(await getJson(fetchImpl, `https://www.codechef.com/api/contests/${contest}/problems/${encodeURIComponent(code)}`));
}
