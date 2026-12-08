import { execFileSync } from 'node:child_process';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { addSolution, createQuestion, deleteQuestion, patchQuestion, recordAttempts, updateQuestion } from '../../src/db/questions';
import { draftFromQuestion, validateDraft } from '../../src/core/draft';
import { gitBlobSha } from '../../src/github/blob';
import { GitHubClient } from '../../src/github/client';
import { questionCommitSubject, TRAILER } from '../../src/github/commit-message';
import { fetchContributions } from '../../src/github/contributions';
import { INDEX_PATH, README_MARKER, SyncEngine } from '../../src/github/engine';
import { normalizeBaseFolder, questionPath, slugSegment } from '../../src/github/paths';
import { solutionFiles } from '../../src/github/render';
import { repoAnalyticsFiles } from '../../src/github/repo-analytics';
import type { GithubConfig } from '../../src/github/store';
import type { Question, Solution } from '../../src/core/model';
import { FakeGitHub } from './fake-github';
import { draft } from './helpers';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

function setup(opts: ConstructorParameters<typeof FakeGitHub>[0] = {}, cfg: Partial<GithubConfig> = {}) {
  const gh = new FakeGitHub(opts);
  const client = new GitHubClient(async () => 'test-token', gh.fetch);
  const config: GithubConfig = {
    login: gh.login,
    owner: gh.owner,
    repo: gh.repo,
    branch: gh.defaultBranch,
    defaultBranch: gh.defaultBranch,
    baseFolder: '',
    private: true,
    syncNotes: true,
    syncDescriptions: false,
    authMethod: 'pat',
    clientId: null,
    connectedAt: '2026-12-08T00:00:00.000Z',
    ...cfg,
  };
  let analytics: (() => Promise<Map<string, string> | null>) | undefined;
  const engine = () => new SyncEngine({ client, config, analyticsFiles: analytics });
  return { gh, client, config, engine, setAnalytics: (f: typeof analytics) => (analytics = f) };
}

const twoSum = () =>
  draft({
    url: 'https://leetcode.com/problems/two-sum/',
    platformId: 'leetcode',
    topics: ['Hash Maps', 'Arrays'],
    difficulty: 'easy',
    platformDifficulty: 'Easy',
    language: 'python',
    code: 'class Solution:\n    def twoSum(self, nums, target):\n        pass\n',
    status: 'accepted',
    attemptCount: 2,
    solvedAt: '2026-12-01T09:00:00.000Z',
    notes: { approach: 'One pass with a hash map.', mistakes: 'Forgot the empty array edge case.', learned: '', general: '' },
  });

const subjects = (gh: FakeGitHub) => gh.commitLog().map((c) => c.message.split('\n')[0]);

describe('git blob ids', () => {
  it('match git hash-object', async () => {
    expect(await gitBlobSha('')).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
    expect(await gitBlobSha('hello\n')).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    const text = 'नमस्ते — ✓ emoji 🐈\n';
    const git = execFileSync('git', ['hash-object', '--stdin'], { input: text }).toString().trim();
    expect(await gitBlobSha(text)).toBe(git);
  });
});

describe('paths', () => {
  it('slugs titles safely', () => {
    expect(slugSegment('Two Sum II - Input Array Is Sorted')).toBe('Two-Sum-II-Input-Array-Is-Sorted');
    expect(slugSegment('Café Crème')).toBe('Cafe-Creme');
    expect(slugSegment('C++ and C#')).toBe('Cpp-and-Csharp');
    expect(slugSegment('CON')).toBe('CON-');
    expect(slugSegment('../../.git')).toBe('git');
    expect(slugSegment('x'.repeat(200)).length).toBe(80);
    expect(normalizeBaseFolder('/my data/../konteyCodey/')).toBe('my-data/konteyCodey');
  });

  it('builds the documented layout and resolves collisions', async () => {
    const q = await createQuestion(twoSum());
    expect(questionPath(q, '', new Map())).toBe('LeetCode/DSA/Hash-Maps/Easy/Two-Sum');
    expect(questionPath(q, 'record', new Map())).toBe('record/LeetCode/DSA/Hash-Maps/Easy/Two-Sum');
    const taken = new Map([['LeetCode/DSA/Hash-Maps/Easy/Two-Sum', 'someone-else']]);
    expect(questionPath(q, '', taken)).toBe('LeetCode/DSA/Hash-Maps/Easy/Two-Sum--two-sum');
    const nonLatin = { ...q, title: 'दो योग', platformQuestionId: null } as Question;
    expect(questionPath(nonLatin, '', new Map())).toMatch(/\/question-[0-9a-f]{8}$/);
  });

  it('names solution files: original, revisions, AI-generated', () => {
    const s = (id: string, language: string, createdAt: string, extra: Partial<Solution> = {}): Solution => ({
      id, questionId: 'q', language, code: '', origin: 'submitted', author: 'user', provenance: 'manual', submittedAt: null, createdAt, ...extra,
    });
    const files = solutionFiles([
      s('1', 'python', '2026-01-01T00:00:00.000Z'),
      s('2', 'python', '2026-01-02T00:00:00.000Z', { origin: 'revision' }),
      s('3', 'cpp', '2026-01-03T00:00:00.000Z'),
      s('4', 'python', '2026-01-04T00:00:00.000Z', { origin: 'ai_generated', author: 'ai' }),
      s('5', 'Scala 3', '2026-01-05T00:00:00.000Z'),
    ]).map((f) => f.path);
    expect(files).toEqual(['solutions/python.py', 'solutions/python.revision-1.py', 'solutions/cpp.cpp', 'solutions/python.ai-1.py', 'solutions/scala-3.txt']);
  });
});

describe('sync engine (against an in-memory GitHub)', () => {
  it('commits a new question with all its files and a meaningful message', async () => {
    const { gh, engine } = setup();
    const q = await createQuestion(twoSum());
    const report = await engine().run({ includeAnalytics: false });
    expect(report).toMatchObject({ synced: 1, failed: [] });
    const files = gh.files();
    const folder = 'LeetCode/DSA/Hash-Maps/Easy/Two-Sum';
    expect([...files.keys()].filter((p) => p.startsWith(folder)).sort()).toEqual(
      ['history.json', 'metadata.json', 'notes.md', 'solutions/python.py'].map((f) => `${folder}/${f}`),
    );
    expect(files.get(`${folder}/solutions/python.py`)).toBe('class Solution:\n    def twoSum(self, nums, target):\n        pass\n');
    expect(JSON.parse(files.get(INDEX_PATH)!).questions).toEqual({ [q.id]: folder });
    const meta = JSON.parse(files.get(`${folder}/metadata.json`)!);
    expect(meta).toMatchObject({ title: 'Two Sum', difficulty: { platform: 'Easy', normalized: 'easy' }, status: { id: 'accepted' } });
    expect(meta.description).toBeUndefined(); // platform text is not published by default
    expect(subjects(gh)[0]).toBe('docs(leetcode): add Two Sum solution');
    expect(gh.commitLog()[0]!.message.endsWith(TRAILER)).toBe(true);
    const stored = (await db.questions.get(q.id))!;
    expect(stored.sync).toMatchObject({ state: 'synced', remotePath: folder, lastError: null });
    const [log] = await db.githubCommits.toArray();
    expect(log).toMatchObject({ kind: 'question', onDefaultBranch: true, linkedToAccount: true, questionIds: [q.id] });
  });

  it('makes no commit when nothing changed (no padding)', async () => {
    const { gh, engine } = setup();
    const q = await createQuestion(twoSum());
    await engine().run({ includeAnalytics: false });
    const before = gh.commitLog().length;
    await db.questions.update(q.id, { sync: { ...(await db.questions.get(q.id))!.sync, state: 'pending' } });
    const report = await engine().run({ includeAnalytics: false });
    expect(report).toMatchObject({ synced: 0, unchanged: 1 });
    expect(gh.commitLog().length).toBe(before);
    expect((await db.questions.get(q.id))!.sync.state).toBe('synced');
  });

  it('describes later changes: new language, revision, attempts, notes, move', async () => {
    const { gh, engine } = setup();
    const q = await createQuestion(twoSum());
    const run = () => engine().run({ includeAnalytics: false });
    await run();
    await addSolution(q.id, { language: 'cpp', code: 'int main(){}\n', origin: 'submitted' });
    await run();
    await addSolution(q.id, { language: 'python', code: 'better\n', origin: 'revision' });
    await run();
    await recordAttempts(q.id, [{ status: 'wrong_answer', language: 'python', submittedAt: '2026-12-08T08:00:00.000Z', provenance: 'manual' }]);
    await run();
    await patchQuestion(q.id, { notes: { ...(await db.questions.get(q.id))!.notes, learned: 'Hash maps trade space for time.' } });
    await run();
    const current = (await db.questions.get(q.id))!;
    const moved = validateDraft({ ...draftFromQuestion(current), topics: ['Arrays'] });
    if (!moved.ok) throw new Error('draft');
    await updateQuestion(q.id, moved.draft);
    await run();
    expect(subjects(gh).slice(0, 6).reverse()).toEqual([
      'docs(leetcode): add Two Sum solution',
      'docs(leetcode): add C++ solution for Two Sum',
      'docs(leetcode): revise Two Sum (Python)',
      'docs(leetcode): record attempt 1 for Two Sum',
      'docs(dsa): update Two Sum notes',
      'docs(leetcode): move Two Sum to DSA/Arrays',
    ]);
    const paths = [...gh.files().keys()];
    expect(paths.some((p) => p.startsWith('LeetCode/DSA/Hash-Maps/'))).toBe(false);
    expect(paths).toContain('LeetCode/DSA/Arrays/Easy/Two-Sum/solutions/python.revision-1.py');
    expect(paths).toContain('LeetCode/DSA/Arrays/Easy/Two-Sum/attempts/attempt-001.json');
  });

  it('respects a notes opt-out and removes notes.md when notes are cleared', async () => {
    const { gh, engine } = setup({}, { syncNotes: false });
    await createQuestion(twoSum());
    await engine().run({ includeAnalytics: false });
    expect([...gh.files().keys()].some((p) => p.endsWith('notes.md'))).toBe(false);

    const s2 = setup();
    await db.githubCommits.clear();
    const q2 = await createQuestion(draft({ title: 'Valid Parentheses', notes: { approach: 'stack', mistakes: '', learned: '', general: '' } }));
    await s2.engine().run({ includeAnalytics: false });
    expect([...s2.gh.files().keys()].some((p) => p.endsWith('Valid-Parentheses/notes.md'))).toBe(true);
    await patchQuestion(q2.id, { notes: { approach: null, mistakes: null, learned: null, general: null } });
    await s2.engine().run({ includeAnalytics: false });
    expect([...s2.gh.files().keys()].some((p) => p.endsWith('Valid-Parentheses/notes.md'))).toBe(false);
  });

  it('rebuilds on the new head when someone else pushed meanwhile', async () => {
    const { gh, engine } = setup();
    await createQuestion(twoSum());
    gh.raceOnce = true;
    const report = await engine().run({ includeAnalytics: false });
    expect(report.synced).toBe(1);
    expect(gh.files().get('OTHER.md')).toBe('someone else was here\n'); // their change survived
  });

  it('initialises an empty repository', async () => {
    const { gh, engine } = setup({ empty: true });
    await createQuestion(twoSum());
    await engine().run({ includeAnalytics: false });
    expect(gh.files().get('README.md')).toContain(README_MARKER);
    expect(subjects(gh)).toHaveLength(2);
  });

  it('works inside a base folder of an existing repository', async () => {
    const { gh, engine } = setup({}, { baseFolder: 'practice-log' });
    await gh.externalPush('README.md', '# My project\n');
    await createQuestion(twoSum());
    await engine().run({ includeAnalytics: false });
    expect([...gh.files().keys()].filter((p) => !p.startsWith('practice-log/'))).toEqual(['README.md']);
    expect(gh.files().get('README.md')).toBe('# My project\n');
  });

  it('flags commits that will not count on the contribution graph', async () => {
    const { engine } = setup({ linkAuthor: false });
    await createQuestion(twoSum());
    await engine().run({ includeAnalytics: false });
    const [c] = await db.githubCommits.toArray();
    expect(c!.linkedToAccount).toBe(false);
  });

  it('records failures with backoff and stops on auth errors', async () => {
    const { gh, engine } = setup();
    await createQuestion(twoSum());
    gh.token = 'rotated';
    await expect(engine().run({ includeAnalytics: false })).rejects.toMatchObject({ status: 401 });
    const due = await SyncEngine.dueQuestions(new Date());
    expect(due).toHaveLength(1);
  });

  it('deletes a question folder only when asked', async () => {
    const { gh, engine } = setup();
    const q = await createQuestion(twoSum());
    const other = await createQuestion(draft({ title: 'Valid Parentheses' }));
    await engine().run({ includeAnalytics: false });
    await deleteQuestion(other.id); // local only
    await deleteQuestion(q.id, { removeFromGitHub: true });
    await engine().run({ includeAnalytics: false });
    const paths = [...gh.files().keys()];
    expect(paths.some((p) => p.includes('Two-Sum'))).toBe(false);
    expect(paths.some((p) => p.includes('Valid-Parentheses'))).toBe(true);
    expect(subjects(gh)[0]).toBe('docs(leetcode): remove Two Sum');
  });

  it('commits analytics only when the recorded numbers change, and never overwrites a foreign README', async () => {
    const { gh, engine, setAnalytics } = setup();
    await gh.externalPush('README.md', '# Somebody else\n');
    await createQuestion(twoSum());
    const now = new Date('2026-12-08T12:00:00Z');
    setAnalytics(async () => {
      const [questions, attempts, sessions, events, reviews] = await Promise.all([
        db.questions.toArray(), db.attempts.toArray(), db.activitySessions.toArray(), db.events.toArray(), db.reviews.toArray(),
      ]);
      return repoAnalyticsFiles({ questions, attempts, sessions, events, reviews }, { name: 'octo', paths: new Map(), baseFolder: '' }, now);
    });
    const r1 = await engine().run({ includeAnalytics: true });
    expect(r1.analyticsCommitted).toBe(true);
    expect(subjects(gh)[0]).toBe('analytics: update December 2026 coding activity');
    expect(gh.files().get('README.md')).toBe('# Somebody else\n');
    expect(gh.files().get('PORTFOLIO.md')).toContain('Two Sum');
    expect(gh.files().has('Analytics/heatmap-dark.svg')).toBe(true);
    const r2 = await engine().run({ includeAnalytics: true });
    expect(r2.analyticsCommitted).toBe(false);
  });
});

describe('commit messages', () => {
  const base = { question: { title: 'Reverse a String', platformId: 'nextwave' as const, platformLabel: null, subject: 'programming' }, movedFrom: null, folder: 'NextWave/Programming/Python/Unknown/Reverse-a-String' };
  it('new question without code', () => {
    expect(questionCommitSubject({ ...base, isNew: true, changes: { added: ['metadata.json'], modified: [], removed: [] } })).toBe(
      'docs(nextwave): add practice question "Reverse a String"',
    );
  });
  it('details only', () => {
    expect(questionCommitSubject({ ...base, isNew: false, changes: { added: [], modified: ['metadata.json', 'history.json'], removed: [] } })).toBe(
      'docs(nextwave): update Reverse a String details',
    );
  });
  it('caps the subject line', () => {
    const long = { ...base, question: { ...base.question, title: 'x'.repeat(200) } };
    expect(questionCommitSubject({ ...long, isNew: false, changes: { added: [], modified: ['metadata.json'], removed: [] } }).length).toBe(72);
  });
});

describe('contributions', () => {
  it('reads GitHub numbers for the year and the repository', async () => {
    const { gh, client } = setup();
    gh.contributionDays = [
      { date: '2026-12-07', contributionCount: 3 },
      { date: '2026-12-08', contributionCount: 1 },
    ];
    const snap = await fetchContributions(client, 2026, `${gh.owner}/${gh.repo}`, new Date('2026-12-08T12:00:00Z'));
    expect(snap).toMatchObject({ id: 'octo:2026', totalContributions: 4, repoCommitContributions: 1 });
    expect(snap.days).toHaveLength(2);
  });
});
