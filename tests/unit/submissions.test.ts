import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { cachingFetch, checkSubmissions, pageInfo, saveFromPage } from '../../src/background/page-intel';
import { saveSettings } from '../../src/core/settings';
import { db } from '../../src/db/database';
import { createQuestion, listAttempts } from '../../src/db/questions';
import { detectFromUrl } from '../../src/platforms/registry';
import { detectionSupport, detectSubmissions, latestResult } from '../../src/platforms/submissions';
import { draft } from './helpers';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')) as Record<string, unknown>;

/** Serves the recorded public responses; anything else is a 404. Counts calls. */
function fakePlatforms(overrides: { codeforces?: unknown } = {}) {
  const calls: string[] = [];
  const fetchImpl = async (input: string, init?: RequestInit) => {
    calls.push(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
    if (input.startsWith('https://codeforces.com/api/user.status')) return ok(overrides.codeforces ?? fixture('codeforces-user-status.json'));
    if (input === 'https://leetcode.com/graphql' && body.includes('recentAcSubmissionList')) return ok(fixture('leetcode-recent-ac.json'));
    if (input === 'https://leetcode.com/graphql' && body.includes('question(')) return ok(fixture('leetcode-question-two-sum.json'));
    return new Response('not found', { status: 404 });
  };
  return { fetchImpl, calls };
}

// Codeforces 2286H in the fixture: WRONG_ANSWER, WRONG_ANSWER, OK (Kotlin), newest last.
const CF_URL = 'https://codeforces.com/problemset/problem/2286/H';
const FIRST_WA = new Date(1796615860 * 1000);
const handles = { codeforcesHandle: 'tourist', leetcodeUsername: 'someone' };

beforeEach(async () => {
  fakeBrowser.reset();
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('submission detection (recorded public data)', () => {
  it('explains when results cannot be detected', () => {
    expect(detectionSupport(detectFromUrl(CF_URL), { codeforcesHandle: null, leetcodeUsername: null })).toMatchObject({ ok: false });
    expect(detectionSupport(detectFromUrl('https://www.hackerrank.com/challenges/solve-me-first/problem'), handles)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('confirm the result'),
    });
    expect(detectionSupport(detectFromUrl(CF_URL), handles)).toEqual({ ok: true, coverage: 'all_verdicts' });
  });

  it('Codeforces: every verdict since the page was opened, with runtime and memory', async () => {
    const { fetchImpl, calls } = fakePlatforms();
    const r = await detectSubmissions(detectFromUrl(CF_URL)!, handles, FIRST_WA, fetchImpl);
    expect(calls[0]).toContain('count=20');
    expect(r.submissions.map((s) => s.verdict)).toEqual(['WRONG_ANSWER', 'WRONG_ANSWER', 'OK']);
    expect(latestResult(r)).toMatchObject({ status: 'accepted', language: 'kotlin', externalId: '401152398', runtimeMs: 218, memoryKb: 2200 });
    expect(r.problem).toMatchObject({ title: 'N Problems During K Days' });
    expect(r.judging).toBe(false);
  });

  it('Codeforces: older submissions are history, not a detected result', async () => {
    const { fetchImpl } = fakePlatforms();
    const r = await detectSubmissions(detectFromUrl(CF_URL)!, handles, new Date(FIRST_WA.getTime() + 2 * 3600_000), fetchImpl);
    expect(r.submissions).toEqual([]);
  });

  it('Codeforces: a submission still in testing is reported as judging, not as a result', async () => {
    const data = fixture('codeforces-user-status.json') as { result: Array<Record<string, unknown>> };
    const testing = { ...data.result[0]!, id: 999, verdict: 'TESTING', creationTimeSeconds: 1796616300 };
    const { fetchImpl } = fakePlatforms({ codeforces: { ...data, result: [testing, ...data.result] } });
    const r = await detectSubmissions(detectFromUrl(CF_URL)!, handles, FIRST_WA, fetchImpl);
    expect(r.judging).toBe(true);
    expect(r.submissions.map((s) => s.externalId)).not.toContain('999');
  });

  it('LeetCode: accepted submissions for this question only', async () => {
    const { fetchImpl } = fakePlatforms();
    const url = 'https://leetcode.com/problems/k-step-array-simulation/description/';
    const r = await detectSubmissions(detectFromUrl(url)!, handles, new Date(1796572804 * 1000), fetchImpl);
    expect(r.coverage).toBe('accepted_only');
    expect(r.submissions).toHaveLength(1);
    expect(r.submissions[0]).toMatchObject({ status: 'accepted', externalId: '2210886503' });
  });
});

describe('caching fetch', () => {
  it('shares one request per endpoint within the window and does not cache errors', async () => {
    let now = 0;
    const inner = vi.fn(async (input: string) => new Response(input.endsWith('bad') ? 'x' : '{"a":1}', { status: input.endsWith('bad') ? 500 : 200 }));
    const f = cachingFetch(inner, 20_000, () => now);
    expect(await (await f('https://x/ok')).json()).toEqual({ a: 1 });
    await f('https://x/ok');
    expect(inner).toHaveBeenCalledTimes(1);
    now = 20_001;
    await f('https://x/ok');
    expect(inner).toHaveBeenCalledTimes(2);
    await f('https://x/bad');
    await f('https://x/bad');
    expect(inner).toHaveBeenCalledTimes(4);
  });
});

describe('checks and saving from the page', () => {
  it('adds verified results to a saved question once, as practice', async () => {
    await saveSettings(handles);
    const q = await createQuestion(draft({ title: 'N Problems During K Days', url: CF_URL, platformId: 'codeforces', subject: 'cp' }));
    const onChange = vi.fn();
    const { fetchImpl } = fakePlatforms();
    const res = await checkSubmissions(CF_URL, FIRST_WA.toISOString(), { fetchImpl, onChange });
    expect(res).toMatchObject({ supported: true, count: 3, recorded: 3, saved: { id: q.id }, shouldAutoSave: false });
    const stored = (await db.questions.get(q.id))!;
    expect(stored).toMatchObject({ status: 'accepted', solvedAt: new Date(1796616241 * 1000).toISOString(), attemptCount: 3 });
    const attempts = await listAttempts(q.id);
    expect(attempts.map((a) => a.platformVerdict)).toEqual(['WRONG_ANSWER', 'WRONG_ANSWER', 'OK']);
    expect(attempts[2]).toMatchObject({ runtimeMs: 218, memoryKb: 2200, provenance: 'extracted' });
    const events = await db.events.where('kind').equals('attempt_recorded').toArray();
    expect(events.every((e) => e.via === null)).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    const again = await checkSubmissions(CF_URL, FIRST_WA.toISOString(), { fetchImpl, onChange });
    expect(again.recorded).toBe(0);
    expect(await listAttempts(q.id)).toHaveLength(3);
  });

  it('manual Save stores what can be verified, with the editor code marked as extracted', async () => {
    await saveSettings(handles);
    const { fetchImpl } = fakePlatforms();
    const res = await saveFromPage(
      { url: CF_URL, title: 'Problem - H - Codeforces', code: 'fun main() {}\n', language: 'kotlin', editor: 'ace' },
      FIRST_WA.toISOString(),
      false,
      { fetchImpl },
    );
    expect(res).toMatchObject({ created: true });
    const q = (await db.questions.toArray())[0]!;
    expect(q).toMatchObject({ title: 'N Problems During K Days', subject: 'cp', status: 'accepted', platformQuestionId: '2286H' });
    expect(q.provenance).toMatchObject({ title: 'extracted', subject: 'suggested', status: 'extracted' });
    const [solution] = await db.solutions.toArray();
    expect(solution).toMatchObject({ language: 'kotlin', code: 'fun main() {}\n', provenance: 'extracted', author: 'user' });
    expect(await listAttempts(q.id)).toHaveLength(3);
  });

  it('automatic save happens only in automatic mode and only after an accepted result', async () => {
    await saveSettings(handles);
    const { fetchImpl } = fakePlatforms();
    const capture = { url: CF_URL, title: null, code: null, language: null, editor: null };
    expect(await saveFromPage(capture, FIRST_WA.toISOString(), true, { fetchImpl })).toMatchObject({ needsReview: expect.any(String), draftId: null });
    expect(await db.questions.count()).toBe(0);

    await saveSettings({ captureMode: 'automatic' });
    const check = await checkSubmissions(CF_URL, FIRST_WA.toISOString(), { fetchImpl });
    expect(check.shouldAutoSave).toBe(true);
    // Before any accepted result: nothing is saved.
    const late = new Date(FIRST_WA.getTime() + 2 * 3600_000).toISOString();
    expect(await saveFromPage(capture, late, true, { fetchImpl })).toMatchObject({ needsReview: expect.any(String) });
    expect(await saveFromPage(capture, FIRST_WA.toISOString(), true, { fetchImpl })).toMatchObject({ created: true });
    expect(await db.questions.count()).toBe(1);
  });

  it('opens the form when something required is missing (no subject for a HackerRank page)', async () => {
    const { fetchImpl } = fakePlatforms();
    const openDashboard = vi.fn(async () => {});
    const url = 'https://www.hackerrank.com/challenges/solve-me-first/problem';
    const res = await saveFromPage({ url, title: 'Solve Me First', code: null, language: null, editor: null }, null, false, { fetchImpl, openDashboard });
    expect(res).toMatchObject({ needsReview: expect.stringContaining('subject'), draftId: expect.any(String) });
    expect(openDashboard).toHaveBeenCalledWith(expect.stringMatching(/^#\/capture\?draft=/));
    expect(await db.questions.count()).toBe(0);
  });

  it('page info: title and difficulty from the platform, honest detection note', async () => {
    const { fetchImpl } = fakePlatforms();
    const info = await pageInfo('https://leetcode.com/problems/two-sum/', 'Two Sum - LeetCode', { fetchImpl });
    expect(info).toMatchObject({ saved: null, title: 'Two Sum', platform: 'LeetCode', difficulty: 'Easy', subject: 'Data Structures & Algorithms' });
    expect(info!.detection).toMatchObject({ supported: false, reason: expect.stringContaining('LeetCode username') });
  });
});
