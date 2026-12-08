/**
 * The sync engine against the real GitHub REST API.
 *
 * Writes only to a temporary branch (`konteycodey-live-test-<time>`) created
 * from the default branch, inside a `konteycodey-live-test/` folder, and
 * deletes that branch afterwards. Commits on a non-default branch never
 * count as contributions, and the branch is gone when the run ends.
 *
 *   KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=<fine-grained token> npm run test:live
 *
 * The token needs Contents: read and write on that repository only.
 *
 * Without KC_LIVE_WRITE=1 only the dry run executes: real reads, and the
 * write requests the engine would send are checked but never sent.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { emptyNotes } from '../../src/core/model';
import { addSolution, createQuestion, deleteQuestion, patchQuestion } from '../../src/db/questions';
import { GitHubClient } from '../../src/github/client';
import { TRAILER } from '../../src/github/commit-message';
import { INDEX_PATH, SyncEngine } from '../../src/github/engine';
import { repoAnalyticsFiles } from '../../src/github/repo-analytics';
import type { GithubConfig } from '../../src/github/store';
import { draft } from '../unit/helpers';

const target = process.env.KC_LIVE_REPO ?? '';
const [owner = '', repo = ''] = target.split('/');
const token = process.env.KC_LIVE_TOKEN ?? 'proxy-injected';
const BASE = 'konteycodey-live-test';
const branch = `${BASE}-${Date.now()}`;

const write = process.env.KC_LIVE_WRITE === '1';

describe.skipIf(!owner || !repo)(`dry run against github.com (${target || 'KC_LIVE_REPO not set'})`, () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('reads the real repository and builds valid write requests without sending them', async () => {
    const sent: Array<{ method: string; path: string; body: unknown }> = [];
    let fakeSeq = 0;
    const fake = () => (++fakeSeq).toString(16).padStart(40, 'f');
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const fetchImpl = async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = new URL(input).pathname;
      if (method === 'GET' && !/\/commits\/f{20}/.test(path)) return fetch(input, init); // real read
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      sent.push({ method, path, body });
      if (method === 'GET') return reply(200, { author: { login: 'dry-run' } });
      if (path.endsWith('/git/trees')) return reply(201, { sha: fake() });
      if (path.endsWith('/git/commits')) return reply(201, { sha: fake(), html_url: 'https://github.com/dry-run', author: { date: new Date().toISOString() } });
      return reply(200, {});
    };
    const client = new GitHubClient(async () => token, fetchImpl);
    const [user, info] = await Promise.all([client.getUser(), client.getRepo(owner, repo)]);
    expect(user.login).toMatch(/\S/);
    expect(info.canPush).toBe(true);
    const head = await client.getBranchHead(owner, repo, info.defaultBranch);
    expect(head).toMatch(/^[0-9a-f]{40}$/);
    const treeSha = await client.getCommitTree(owner, repo, head!);
    const { entries, truncated } = await client.getTree(owner, repo, treeSha);
    expect(truncated).toBe(false);
    expect(entries.some((e) => e.type === 'blob' && e.path === 'README.md')).toBe(true);
    expect(client.rate.remaining).not.toBeNull();

    const config: GithubConfig = {
      login: user.login, owner: info.owner, repo: info.name, branch: info.defaultBranch, defaultBranch: info.defaultBranch,
      baseFolder: BASE, private: info.private, syncNotes: true, syncDescriptions: false, authMethod: 'pat', clientId: null,
      connectedAt: new Date().toISOString(),
    };
    await createQuestion(draft({ url: 'https://leetcode.com/problems/two-sum/', platformId: 'leetcode', topics: ['Hash Maps'], difficulty: 'easy', language: 'python', code: 'print(1)\n', status: 'accepted' }));
    const report = await new SyncEngine({ client, config }).run({ includeAnalytics: false });
    expect(report).toMatchObject({ synced: 1, failed: [] });

    const [tree, commit, ref] = sent.filter((r) => r.method !== 'GET');
    expect(tree).toMatchObject({ method: 'POST', path: `/repos/${info.owner}/${info.name}/git/trees`, body: { base_tree: treeSha } });
    const treeEntries = (tree!.body as { tree: Array<{ path: string; mode: string; type: string; content?: string }> }).tree;
    expect(treeEntries.length).toBeGreaterThan(0);
    for (const e of treeEntries) {
      expect(e.path.startsWith(`${BASE}/`)).toBe(true);
      expect(e).toMatchObject({ mode: '100644', type: 'blob' });
      expect(typeof e.content).toBe('string');
    }
    // The real repository's own files are kept through base_tree, never rewritten.
    expect(treeEntries.some((e) => !e.path.startsWith(`${BASE}/`))).toBe(false);
    expect(commit).toMatchObject({ method: 'POST', body: { parents: [head] } });
    expect(String((commit!.body as { message: string }).message).split('\n')[0]).toBe('docs(leetcode): add Two Sum solution');
    expect(ref).toMatchObject({ method: 'PATCH', path: `/repos/${info.owner}/${info.name}/git/refs/heads/${info.defaultBranch}`, body: { force: false } });
  });
});

describe.skipIf(!owner || !repo || !write)(`sync engine writing to github.com (${target || 'KC_LIVE_REPO not set'})`, () => {
  const client = new GitHubClient(async () => token, (input, init) => fetch(input, init));
  let config: GithubConfig;
  let created = false;

  const engine = () =>
    new SyncEngine({
      client,
      config,
      analyticsFiles: async () => {
        const [questions, attempts, sessions, events, reviews] = await Promise.all([
          db.questions.toArray(),
          db.attempts.toArray(),
          db.activitySessions.toArray(),
          db.events.toArray(),
          db.reviews.toArray(),
        ]);
        return repoAnalyticsFiles({ questions, attempts, sessions, events, reviews }, { name: config.login, paths: new Map(), baseFolder: BASE }, new Date());
      },
    });

  /** Every file path on the test branch. */
  async function remotePaths(): Promise<string[]> {
    const head = await client.getBranchHead(owner, repo, branch);
    const tree = await client.getCommitTree(owner, repo, head!);
    const { entries, truncated } = await client.getTree(owner, repo, tree);
    expect(truncated).toBe(false);
    return entries.filter((e) => e.type === 'blob').map((e) => e.path);
  }

  async function remoteText(path: string): Promise<string> {
    const head = await client.getBranchHead(owner, repo, branch);
    const tree = await client.getCommitTree(owner, repo, head!);
    const { entries } = await client.getTree(owner, repo, tree);
    const entry = entries.find((e) => e.path === path);
    if (!entry) throw new Error(`missing ${path}`);
    return client.getBlobText(owner, repo, entry.sha);
  }

  beforeAll(async () => {
    const [user, info] = await Promise.all([client.getUser(), client.getRepo(owner, repo)]);
    expect(info.canPush).toBe(true);
    const base = await client.getBranchHead(owner, repo, info.defaultBranch);
    await client.createRef(owner, repo, branch, base!);
    created = true;
    config = {
      login: user.login,
      owner: info.owner,
      repo: info.name,
      branch,
      defaultBranch: info.defaultBranch,
      baseFolder: BASE,
      private: info.private,
      syncNotes: true,
      syncDescriptions: false,
      authMethod: 'pat',
      clientId: null,
      connectedAt: new Date().toISOString(),
    };
  });

  afterAll(async () => {
    if (created) await client.request('DELETE', `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`);
  });

  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('commits, skips unchanged runs, records changes and removals on the real API', async () => {
    const folder = `${BASE}/LeetCode/DSA/Hash-Maps/Easy/Two-Sum`;
    const q = await createQuestion(
      draft({
        url: 'https://leetcode.com/problems/two-sum/',
        platformId: 'leetcode',
        topics: ['Hash Maps', 'Arrays'],
        difficulty: 'easy',
        platformDifficulty: 'Easy',
        language: 'python',
        code: 'class Solution:\n    def twoSum(self, nums, target):\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen:\n                return [seen[target - n], i]\n            seen[n] = i\n',
        status: 'accepted',
        attemptCount: 2,
        solvedAt: '2026-12-01T09:00:00.000Z',
        notes: { approach: 'One pass with a hash map.', mistakes: '', learned: '', general: '' },
      }),
    );

    // 1. First sync: question files + analytics, each in its own commit.
    const r1 = await engine().run({ includeAnalytics: true });
    expect(r1).toMatchObject({ synced: 1, failed: [], analyticsCommitted: true });
    const paths = await remotePaths();
    expect(paths.filter((p) => p.startsWith(folder)).sort()).toEqual(
      ['history.json', 'metadata.json', 'notes.md', 'solutions/python.py'].map((f) => `${folder}/${f}`),
    );
    expect(paths).toContain(`${BASE}/${INDEX_PATH}`);
    expect(paths).toContain(`${BASE}/Analytics/platform-stats.json`);
    expect(await remoteText(`${folder}/solutions/python.py`)).toContain('seen[n] = i');
    const subjects = r1.commits.map((c) => c.message.split('\n')[0]);
    expect(subjects[0]).toBe('docs(leetcode): add Two Sum solution');
    expect(r1.commits.every((c) => c.message.endsWith(TRAILER) && c.onDefaultBranch === false)).toBe(true);
    expect((await db.questions.get(q.id))!.sync).toMatchObject({ state: 'synced', remotePath: folder });

    // 2. Nothing changed: no commit at all.
    const head1 = await client.getBranchHead(owner, repo, branch);
    const r2 = await engine().run({ includeAnalytics: true });
    expect(r2).toMatchObject({ synced: 0, analyticsCommitted: false, commits: [] });
    expect(await client.getBranchHead(owner, repo, branch)).toBe(head1);

    // 3. A second language and a notes change: one question commit describing both.
    await addSolution(q.id, { language: 'cpp', code: 'class Solution {};\n', origin: 'submitted' });
    await patchQuestion(q.id, { notes: { ...emptyNotes(), approach: 'One pass with a hash map.', mistakes: 'Returned values instead of indices.' } });
    const r3 = await engine().run({ includeAnalytics: false });
    expect(r3.commits).toHaveLength(1);
    expect(r3.commits[0]!.message.split('\n')[0]).toMatch(/^docs\(leetcode\): .*Two Sum/);
    expect(await remotePaths()).toContain(`${folder}/solutions/cpp.cpp`);
    expect(await remoteText(`${folder}/notes.md`)).toContain('Returned values instead of indices.');

    // 4. Removal only when asked.
    await deleteQuestion(q.id, { removeFromGitHub: true });
    const r4 = await engine().run({ includeAnalytics: false });
    expect(r4.commits[0]!.message.split('\n')[0]).toBe('docs(leetcode): remove Two Sum');
    expect((await remotePaths()).some((p) => p.startsWith(folder))).toBe(false);

    // 5. Rate-limit headers were read from real responses.
    expect(client.rate.remaining).not.toBeNull();
  });
});
