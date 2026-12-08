/**
 * HackerRank challenge details: GET /rest/contests/{contest}/challenges/{slug}
 * (contest `master` for the practice track). Verified 2026-12-08 without
 * cookies. Fixture: tests/fixtures/hackerrank-challenge-solve-me-first.json.
 */
import { z } from 'zod';
import { htmlToText } from '../../core/html';
import type { ExtractedQuestion } from '../types';
import { getJson, PlatformApiError, type FetchLike } from './http';

const Challenge = z.object({
  status: z.boolean().optional(),
  model: z
    .object({
      slug: z.string(),
      name: z.string(),
      difficulty_name: z.string().nullable().optional(),
      body_html: z.string().nullable().optional(),
      preview: z.string().nullable().optional(),
      track: z.object({ name: z.string().nullable().optional(), track_name: z.string().nullable().optional() }).nullable().optional(),
      topics: z.array(z.unknown()).nullable().optional(),
    })
    .nullable()
    .optional(),
});

export function parseHackerRankChallenge(json: unknown): ExtractedQuestion | null {
  const parsed = Challenge.safeParse(json);
  if (!parsed.success) throw new PlatformApiError('Unexpected response from HackerRank');
  const m = parsed.data.model;
  if (!m) return null;
  const track = m.track ?? null;
  const tags = [track?.name].filter((x): x is string => !!x);
  return {
    title: m.name,
    platformQuestionId: m.slug,
    description: htmlToText(m.body_html) ?? m.preview ?? null,
    platformDifficulty: m.difficulty_name ?? null,
    tags,
    category: track?.track_name ?? null,
    locked: false,
    source: 'HackerRank REST',
  };
}

/** Contest slug from a challenge URL (`master` outside contests). */
export function hackerRankContest(url: URL): string {
  const seg = url.pathname.split('/').filter(Boolean);
  return seg[0] === 'contests' && seg[1] ? seg[1] : 'master';
}

export async function fetchHackerRankChallenge(url: URL, slug: string, fetchImpl: FetchLike): Promise<ExtractedQuestion | null> {
  const contest = encodeURIComponent(hackerRankContest(url));
  return parseHackerRankChallenge(
    await getJson(fetchImpl, `https://www.hackerrank.com/rest/contests/${contest}/challenges/${encodeURIComponent(slug)}`),
  );
}
