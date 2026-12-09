import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isStale } from '../../src/core/platform-stats';
import { getStoredProfile, refreshProfile } from '../../src/db/platform-stats';
import { db } from '../../src/db/database';
import { fetchCodeforcesProfile, parseCodeforcesProfile } from '../../src/platforms/api/codeforces';
import { fetchLeetCodeProfile, parseLeetCodeProfile } from '../../src/platforms/api/leetcode';

const fixture = (name: string): unknown => JSON.parse(readFileSync(`tests/fixtures/${name}`, 'utf8'));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('LeetCode profile (recorded from leetcode.com/graphql, 2026-12-09)', () => {
  it('reads solved counts per difficulty against the platform totals, ranking and contest rating', () => {
    const p = parseLeetCodeProfile(fixture('leetcode-profile.json'))!;
    expect(p).toEqual({
      kind: 'leetcode',
      username: 'example_user',
      solved: 716,
      totalQuestions: 4138,
      byDifficulty: [
        { difficulty: 'Easy', solved: 128, total: 979 },
        { difficulty: 'Medium', solved: 431, total: 2160 },
        { difficulty: 'Hard', solved: 157, total: 999 },
      ],
      ranking: 96572,
      contest: { rating: 2204, attended: 27, globalRanking: 7693, topPercentage: 0.9 },
    });
  });

  it('says clearly when the user does not exist', async () => {
    expect(parseLeetCodeProfile(fixture('leetcode-profile-missing.json'))).toBeNull();
    const fetchImpl = vi.fn(async () => json(fixture('leetcode-profile-missing.json')));
    await expect(fetchLeetCodeProfile('nobody', fetchImpl)).rejects.toThrow('LeetCode could not find the user “nobody”.');
  });

  it('sends no cookies and only the username', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => json(fixture('leetcode-profile.json')));
    await fetchLeetCodeProfile(' example_user ', fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://leetcode.com/graphql');
    expect(init?.credentials).toBe('omit');
    expect(JSON.parse(String(init?.body)).variables).toEqual({ username: 'example_user' });
  });

  it('treats a user without rated contests as having no contest rating', () => {
    const raw = fixture('leetcode-profile.json') as { data: Record<string, unknown> };
    raw.data.userContestRanking = null;
    expect(parseLeetCodeProfile(raw)!.contest).toBeNull();
  });
});

describe('Codeforces profile (recorded from the official API, 2026-12-09)', () => {
  it('keeps only rating fields from user.info and the rating history in order', () => {
    const p = parseCodeforcesProfile(fixture('codeforces-user-info.json'), fixture('codeforces-user-rating.json'));
    expect(p).toMatchObject({ kind: 'codeforces', handle: 'tourist', rating: 3408, maxRating: 4009, rank: 'legendary grandmaster', maxRank: 'tourist' });
    expect(JSON.stringify(p)).not.toMatch(/Example City|firstName|avatar|organization/);
    expect(p.history).toHaveLength(311);
    expect(p.history[0]).toEqual({ contestId: 2, contestName: 'Codeforces Beta Round 2', at: '2010-02-25T19:00:00.000Z', rank: 14, oldRating: 0, newRating: 1602 });
    expect(p.history.at(-1)!.newRating).toBe(3408);
  });

  it('waits between the two requests and names a missing handle', async () => {
    const pause = vi.fn(async () => undefined);
    const ok = vi.fn(async (url: string) => json(fixture(url.includes('user.info') ? 'codeforces-user-info.json' : 'codeforces-user-rating.json')));
    await fetchCodeforcesProfile('tourist', ok, pause);
    expect(ok.mock.calls.map((c) => c[0])).toEqual([
      'https://codeforces.com/api/user.info?handles=tourist',
      'https://codeforces.com/api/user.rating?handle=tourist',
    ]);
    expect(pause).toHaveBeenCalledWith(2000);

    const missing = vi.fn(async () => json({ status: 'FAILED', comment: 'handles: User with handle nobody not found' }, 400));
    await expect(fetchCodeforcesProfile('nobody', missing, pause)).rejects.toThrow('Codeforces could not find the handle “nobody”.');
  });
});

describe('profile cache', () => {
  it('stores the profile with its source and fetch time, per handle', async () => {
    const fetchImpl = vi.fn(async () => json(fixture('leetcode-profile.json')));
    const now = new Date('2026-12-09T10:00:00Z');
    const stored = await refreshProfile('leetcode', 'Example_User', fetchImpl, now);
    expect(stored).toMatchObject({ platform: 'leetcode', handle: 'Example_User', fetchedAt: '2026-12-09T10:00:00.000Z' });
    expect(stored.source).toContain('leetcode.com/graphql');
    expect((await getStoredProfile('leetcode', 'example_user'))?.profile.kind).toBe('leetcode');
    // A different handle never shows someone else's numbers.
    expect(await getStoredProfile('leetcode', 'someone_else')).toBeNull();
  });

  it('refreshes after six hours', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    expect(isStale('2026-12-09T07:00:00Z', now)).toBe(false);
    expect(isStale('2026-12-09T05:59:00Z', now)).toBe(true);
    expect(isStale('not a date', now)).toBe(true);
  });
});
