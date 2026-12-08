import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { htmlToText } from '../../src/core/html';
import { guessLanguage } from '../../src/core/taxonomy';
import { db } from '../../src/db/database';
import { listAttempts } from '../../src/db/questions';
import { importCodeforcesGroups, summarizeGroup } from '../../src/import/codeforces';
import { importLeetCode } from '../../src/import/leetcode';
import { parseCodeChefProblem } from '../../src/platforms/api/codechef';
import { groupByProblem, mapVerdict, parseUserStatus } from '../../src/platforms/api/codeforces';
import { parseHackerRankChallenge } from '../../src/platforms/api/hackerrank';
import { parseLeetCodeQuestion, parseRecentAccepted } from '../../src/platforms/api/leetcode';
import { fetchMetadata, suggestClassification } from '../../src/platforms/metadata';
import { detectFromUrl } from '../../src/platforms/registry';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')) as unknown;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('platform API parsers (real responses recorded 2026-12-08)', () => {
  it('LeetCode question', () => {
    const q = parseLeetCodeQuestion(fixture('leetcode-question-two-sum.json'))!;
    expect(q).toMatchObject({ title: 'Two Sum', platformQuestionId: 'two-sum', platformDifficulty: 'Easy', locked: false });
    expect(q.tags).toEqual(['Array', 'Hash Table']);
    expect(q.description).toContain('return indices of the two numbers');
    expect(q.description).not.toMatch(/<[a-z]/i);
  });

  it('LeetCode recent accepted submissions', () => {
    const subs = parseRecentAccepted(fixture('leetcode-recent-ac.json'));
    expect(subs).toHaveLength(3);
    expect(subs[0]!.submittedAt).toBe(new Date(1796572804 * 1000).toISOString());
  });

  it('LeetCode unknown user surfaces the error', () => {
    expect(() => parseRecentAccepted({ errors: [{ message: 'That user does not exist.' }], data: { recentAcSubmissionList: null } })).toThrow(
      'That user does not exist.',
    );
  });

  it('HackerRank challenge', () => {
    const q = parseHackerRankChallenge(fixture('hackerrank-challenge-solve-me-first.json'))!;
    expect(q).toMatchObject({ title: 'Solve Me First', platformQuestionId: 'solve-me-first', platformDifficulty: 'Easy', category: 'Algorithms' });
    expect(q.tags).toEqual(['Warmup']);
  });

  it('CodeChef problem', () => {
    const q = parseCodeChefProblem(fixture('codechef-problem-flow001.json'))!;
    expect(q).toMatchObject({ title: 'Add Two Numbers', platformQuestionId: 'FLOW001', platformDifficulty: '400' });
    expect(q.tags).toEqual(['Implementation', 'Algorithms']);
    expect(q.description).toContain('add these two numbers');
  });

  it('Codeforces user.status grouping and verdicts', () => {
    const subs = parseUserStatus(fixture('codeforces-user-status.json'));
    const groups = groupByProblem(subs);
    const h = groups.find((g) => g.platformQuestionId === '2286H')!;
    expect(h.url).toBe('https://codeforces.com/problemset/problem/2286/H');
    expect(h.submissions.map((s) => s.verdict)).toEqual(['WRONG_ANSWER', 'WRONG_ANSWER', 'OK']);
    const s = summarizeGroup(h);
    expect(s.status).toBe('accepted');
    expect(s.attempts.map((a) => a.status)).toEqual(['wrong_answer', 'wrong_answer', 'accepted']);
    expect(mapVerdict('TESTING')).toBeNull();
    expect(mapVerdict('CHALLENGED')).toBe('attempted');
    expect(() => parseUserStatus({ status: 'FAILED', comment: 'handle: User with handle x not found' })).toThrow('not found');
  });

  it('classification suggestions only on clear signals', () => {
    expect(suggestClassification('leetcode', { tags: ['Array'], category: null, platformDifficulty: 'Easy' })).toEqual({ subject: 'dsa', difficulty: 'easy' });
    expect(suggestClassification('hackerrank', { tags: [], category: 'SQL', platformDifficulty: 'Medium' }).subject).toBe('dbms');
    expect(suggestClassification('codechef', { tags: [], category: null, platformDifficulty: '400' })).toEqual({ subject: 'cp', difficulty: 'custom' });
    expect(suggestClassification('nextwave', { tags: [], category: null, platformDifficulty: null })).toEqual({ subject: null, difficulty: 'unknown' });
  });

  it('fetchMetadata picks the right endpoint and never calls one for NextWave', async () => {
    const urls: string[] = [];
    const fake = async (u: string) => {
      urls.push(u);
      return new Response(JSON.stringify(fixture('hackerrank-challenge-solve-me-first.json')), { status: 200 });
    };
    const d = detectFromUrl('https://www.hackerrank.com/challenges/solve-me-first/problem')!;
    expect((await fetchMetadata(d, 'https://www.hackerrank.com/challenges/solve-me-first/problem', fake))!.title).toBe('Solve Me First');
    expect(urls[0]).toBe('https://www.hackerrank.com/rest/contests/master/challenges/solve-me-first');
    expect(await fetchMetadata(detectFromUrl('https://learning.ccbp.in/x')!, 'https://learning.ccbp.in/x', fake)).toBeNull();
    expect(urls).toHaveLength(1);
  });
});

describe('platform imports', () => {
  it('imports Codeforces history idempotently, with failed attempts kept', async () => {
    const groups = groupByProblem(parseUserStatus(fixture('codeforces-user-status.json')));
    const now = new Date('2026-12-08T12:00:00Z');
    const first = await importCodeforcesGroups(groups, now);
    expect(first.questionsAdded).toBe(groups.length);
    expect(first.errors).toEqual([]);
    const second = await importCodeforcesGroups(groups, now);
    expect(second).toMatchObject({ questionsAdded: 0, attemptsAdded: 0 });
    const q = (await db.questions.toArray()).find((x) => x.platformQuestionId === '2286H')!;
    expect(q).toMatchObject({ status: 'accepted', subject: 'cp', attemptCount: 3 });
    expect(q.solvedAt).toBe(new Date(groups.find((g) => g.platformQuestionId === '2286H')!.submissions[2]!.creationTimeSeconds * 1000).toISOString());
    const attempts = await listAttempts(q.id);
    expect(attempts.map((a) => [a.attemptNumber, a.status, a.language])).toEqual([
      [1, 'wrong_answer', 'kotlin'],
      [2, 'wrong_answer', 'kotlin'],
      [3, 'accepted', 'kotlin'],
    ]);
    // Imported events are marked so they do not count as practice on the import day.
    const events = await db.events.where('questionId').equals(q.id).toArray();
    expect(events.every((e) => e.via === 'import')).toBe(true);
  });

  it('imports LeetCode recent accepted submissions with question details', async () => {
    const calls: string[] = [];
    const fake = async (_u: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { variables: Record<string, unknown> };
      calls.push(Object.keys(body.variables).join(','));
      if ('username' in body.variables) return new Response(JSON.stringify(fixture('leetcode-recent-ac.json')));
      const q = fixture('leetcode-question-two-sum.json') as { data: { question: Record<string, unknown> } };
      const slug = String(body.variables.titleSlug);
      return new Response(JSON.stringify({ data: { question: { ...q.data.question, titleSlug: slug, title: slug } } }));
    };
    const r = await importLeetCode('someone', fake, new Date('2026-12-08T12:00:00Z'), 0);
    expect(r).toMatchObject({ questionsAdded: 3, attemptsAdded: 3, errors: [] });
    const again = await importLeetCode('someone', fake, new Date('2026-12-08T12:00:00Z'), 0);
    expect(again).toMatchObject({ questionsAdded: 0, attemptsAdded: 0, skipped: 3 });
    const qs = await db.questions.toArray();
    expect(qs.every((q) => q.status === 'accepted' && q.attemptCount === null && q.difficulty === 'easy')).toBe(true);
  });
});

describe('helpers', () => {
  it('converts platform HTML to plain text', () => {
    expect(htmlToText('<p>a &lt;b&gt; <code>x</code>&nbsp;y</p><script>alert(1)</script><ul><li>one</li></ul>')).toBe('a <b> x y\n\n- one');
    expect(htmlToText('&#60;&#x3e;&amp;')).toBe('<>&');
    expect(htmlToText('')).toBeNull();
  });

  it.each([
    ['python3', 'python'],
    ['PyPy 3.10 (7.3.15, 64bit)', 'python'],
    ['PYTH 3', 'python'],
    ['GNU G++17 7.3.0', 'cpp'],
    ['cpp14', 'cpp'],
    ['Kotlin 2.2', 'kotlin'],
    ['java8', 'java'],
    ['Java 21 64bit', 'java'],
    ['JavaScript V8 4.8.0', 'javascript'],
    ['NODEJS', 'javascript'],
    ['C# 10, .NET SDK 6.0', 'csharp'],
    ['GNU C11 5.1.0', 'c'],
    ['mysql', 'sql'],
    ['Go 1.22.2', 'go'],
    ['Rust 1.75.0 (2021)', 'rust'],
    ['TS', 'typescript'],
    ['Haskell', null],
  ])('guesses %s → %s', (raw, id) => expect(guessLanguage(raw)).toBe(id));
});
