/**
 * The sync engine (docs/04-github.md §4). Runs in the background worker.
 *
 * For each question that changed locally, it renders the question's files,
 * compares Git blob IDs with the repository tree, and writes one commit
 * containing only what changed (blobs → tree → commit → fast-forward ref).
 * Unchanged questions produce no commit. Analytics/README updates are a
 * separate commit, at most at the configured cadence and only if changed.
 */
import type { GithubCommit, Question } from '../core/model';
import { db } from '../db/database';
import { gitBlobSha } from './blob';
import { GitHubClient, GitHubError, type NewTreeEntry, type TreeEntry } from './client';
import {
  analyticsCommitMessage,
  questionCommitMessage,
  removalCommitMessage,
  type FileChanges,
} from './commit-message';
import { isManagedFile, json, renderQuestionFiles } from './render';
import { questionPath, withBase } from './paths';
import type { GithubConfig } from './store';

export const INDEX_PATH = '.konteycodey/index.json';
/** Marks a README konteyCodey wrote; a README without it is never overwritten. */
export const README_MARKER = '<!-- konteycodey:portfolio -->';
export const SCHEMA_PATH = '.konteycodey/schema-version.json';

const MAX_REF_RETRIES = 3;
const BACKOFF_STEPS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000, 60 * 60_000];

/** Repository files the engine regenerates outside question folders. */
export type RepoFiles = Map<string, string>;

export interface SyncDeps {
  client: GitHubClient;
  config: GithubConfig;
  now?: () => Date;
  /** Builds Analytics/* and README.md (relative to the base folder); null skips them this run. */
  analyticsFiles?: () => Promise<RepoFiles | null>;
}

export interface SyncReport {
  commits: GithubCommit[];
  synced: number;
  unchanged: number;
  failed: Array<{ questionId: string; error: string }>;
  analyticsCommitted: boolean;
}

interface RemoteState {
  head: string | null;
  tree: string | null;
  /** path → blob sha */
  files: Map<string, string>;
  index: Record<string, string>;
}

function prefixed(files: Map<string, string>, folder: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [rel, content] of files) out.set(`${folder}/${rel}`, content);
  return out;
}

export class SyncEngine {
  private readonly owner: string;
  private readonly repo: string;
  private readonly branch: string;
  private remote: RemoteState = { head: null, tree: null, files: new Map(), index: {} };

  constructor(private readonly deps: SyncDeps) {
    this.owner = deps.config.owner;
    this.repo = deps.config.repo;
    this.branch = deps.config.branch;
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private get indexPath() {
    return withBase(this.deps.config.baseFolder, INDEX_PATH);
  }

  /** Loads the branch head, the full tree and konteyCodey's path index. */
  async loadRemote(): Promise<void> {
    const { client } = this.deps;
    const head = await client.getBranchHead(this.owner, this.repo, this.branch);
    if (!head) {
      this.remote = { head: null, tree: null, files: new Map(), index: {} };
      return;
    }
    const tree = await client.getCommitTree(this.owner, this.repo, head);
    const { entries, truncated } = await client.getTree(this.owner, this.repo, tree);
    if (truncated) throw new GitHubError('The repository is too large to read in one request; use a dedicated repository or folder.', 413);
    const files = new Map<string, string>();
    for (const e of entries as TreeEntry[]) if (e.type === 'blob') files.set(e.path, e.sha);
    let index: Record<string, string> = {};
    const indexSha = files.get(this.indexPath);
    if (indexSha) {
      try {
        const parsed = JSON.parse(await client.getBlobText(this.owner, this.repo, indexSha)) as { questions?: Record<string, string> };
        index = parsed.questions ?? {};
      } catch {
        index = {}; // unreadable index: rebuilt from local remote paths
      }
    }
    this.remote = { head, tree, files, index };
  }

  /** Creates the first commit of an empty repository or a missing branch. */
  private async ensureBranch(): Promise<void> {
    if (this.remote.head) return;
    const { client } = this.deps;
    const readme = withBase(this.deps.config.baseFolder, 'README.md');
    const repoInfo = await client.getRepo(this.owner, this.repo);
    if (repoInfo.empty) {
      await client.putFile(
        this.owner,
        this.repo,
        readme,
        `${README_MARKER}\n# konteyCodey\n\nMy coding practice, recorded by konteyCodey.\n`,
        'docs: start konteyCodey learning record\n\nGenerated-by: konteyCodey',
        this.branch,
      );
    } else {
      const base = await client.getBranchHead(this.owner, this.repo, repoInfo.defaultBranch);
      if (!base) throw new GitHubError(`Branch ${this.branch} does not exist`, 404);
      await client.createRef(this.owner, this.repo, this.branch, base);
    }
    await this.loadRemote();
  }

  /**
   * Writes one commit with the given file contents (path → content, null =
   * delete). Files whose blob ID already matches are left out; returns null
   * when nothing differs. Retries from the new head if the branch moved.
   */
  async commitFiles(
    files: Map<string, string | null>,
    message: (c: FileChanges) => string,
    /** A commit is made only if at least one of these paths changed (bookkeeping files ride along). */
    significant: (path: string) => boolean = () => true,
  ): Promise<{ sha: string; url: string; changes: FileChanges; at: string } | null> {
    const { client } = this.deps;
    for (let attempt = 0; attempt <= MAX_REF_RETRIES; attempt++) {
      await this.ensureBranch();
      const changes: FileChanges = { added: [], modified: [], removed: [] };
      const entries: NewTreeEntry[] = [];
      const newShas = new Map<string, string | null>();
      for (const [path, content] of files) {
        const current = this.remote.files.get(path);
        if (content === null) {
          if (current) {
            entries.push({ path, mode: '100644', type: 'blob', sha: null });
            changes.removed.push(path);
            newShas.set(path, null);
          }
          continue;
        }
        const sha = await gitBlobSha(content);
        if (current === sha) continue;
        entries.push({ path, mode: '100644', type: 'blob', content });
        (current ? changes.modified : changes.added).push(path);
        newShas.set(path, sha);
      }
      if (!entries.some((e) => significant(e.path))) return null;
      const tree = await client.createTree(this.owner, this.repo, this.remote.tree, entries);
      const commit = await client.createCommit(this.owner, this.repo, message(changes), tree, this.remote.head ? [this.remote.head] : []);
      try {
        await client.updateRef(this.owner, this.repo, this.branch, commit.sha);
      } catch (e) {
        if (e instanceof GitHubError && e.isNotFastForward && attempt < MAX_REF_RETRIES) {
          await this.loadRemote(); // someone pushed meanwhile: rebuild on the new head
          continue;
        }
        throw e;
      }
      this.remote.head = commit.sha;
      this.remote.tree = tree;
      for (const [path, sha] of newShas) {
        if (sha === null) this.remote.files.delete(path);
        else this.remote.files.set(path, sha);
      }
      return { sha: commit.sha, url: commit.html_url, changes, at: commit.author?.date ?? this.now().toISOString() };
    }
    throw new GitHubError('The branch kept moving; try again later.', 409);
  }

  private indexFile(): string {
    const sorted = Object.fromEntries(Object.entries(this.remote.index).sort(([a], [b]) => a.localeCompare(b)));
    return json({ generator: 'konteyCodey', questions: sorted });
  }

  private async recordCommit(
    result: { sha: string; url: string; changes: FileChanges; at: string },
    kind: GithubCommit['kind'],
    message: string,
    questionIds: string[],
  ): Promise<GithubCommit> {
    let linked: boolean | null = null;
    try {
      const login = await this.deps.client.getCommitAuthorLogin(this.owner, this.repo, result.sha);
      linked = login !== null && login.toLowerCase() === this.deps.config.login.toLowerCase();
    } catch {
      linked = null; // checked again later from the dashboard
    }
    const commit: GithubCommit = {
      sha: result.sha,
      repo: `${this.owner}/${this.repo}`,
      branch: this.branch,
      onDefaultBranch: this.branch === this.deps.config.defaultBranch,
      kind,
      message,
      htmlUrl: result.url ?? null,
      committedAt: new Date(result.at).toISOString(),
      questionIds,
      filesAdded: result.changes.added,
      filesModified: result.changes.modified,
      filesRemoved: result.changes.removed,
      linkedToAccount: linked,
    };
    await db.githubCommits.put(commit);
    return commit;
  }

  /** Syncs one question. Returns the commit, or null when GitHub already matched. */
  async syncQuestion(q: Question): Promise<GithubCommit | null> {
    const cfg = this.deps.config;
    const [solutions, attempts, events] = await Promise.all([
      db.solutions.where('questionId').equals(q.id).toArray(),
      db.attempts.where('questionId').equals(q.id).toArray(),
      db.events.where('questionId').equals(q.id).toArray(),
    ]);
    const rendered = renderQuestionFiles(
      { question: q, solutions, attempts, events },
      { includeNotes: cfg.syncNotes, includeDescription: cfg.syncDescriptions },
    );
    const owners = new Map(Object.entries(this.remote.index).map(([id, p]) => [p, id]));
    const oldFolder = this.remote.index[q.id] ?? q.sync.remotePath ?? null;
    const others = new Map([...owners].filter(([, id]) => id !== q.id));
    const fresh = questionPath(q, cfg.baseFolder, others);
    // Keep the existing folder while the classification is unchanged (including a collision suffix).
    const folder = oldFolder && (oldFolder === fresh || oldFolder.startsWith(`${fresh}--`)) ? oldFolder : fresh;

    const files = new Map<string, string | null>(prefixed(rendered, folder));
    // Managed files that no longer exist (e.g. notes cleared) are removed.
    for (const path of this.remote.files.keys()) {
      if (path.startsWith(`${folder}/`) && isManagedFile(path.slice(folder.length + 1)) && !files.has(path)) files.set(path, null);
    }
    const movedFrom = oldFolder && oldFolder !== folder ? oldFolder : null;
    if (movedFrom) {
      for (const path of this.remote.files.keys()) {
        if (path.startsWith(`${movedFrom}/`) && isManagedFile(path.slice(movedFrom.length + 1))) files.set(path, null);
      }
    }
    const isNew = ![...this.remote.files.keys()].some((p) => p.startsWith(`${folder}/`) || (movedFrom && p.startsWith(`${movedFrom}/`)));
    this.remote.index[q.id] = folder;
    files.set(this.indexPath, this.indexFile());
    files.set(withBase(cfg.baseFolder, SCHEMA_PATH), json({ generator: 'konteyCodey', questionSchema: 1, layout: 1 }));

    const inQuestion = (p: string) => p.startsWith(`${folder}/`) || (movedFrom !== null && p.startsWith(`${movedFrom}/`));
    const toRel = (p: string) => (p.startsWith(`${folder}/`) ? p.slice(folder.length + 1) : p.slice(movedFrom!.length + 1));
    const rel = (paths: string[]) => paths.filter(inQuestion).map(toRel);
    let message = '';
    const result = await this.commitFiles(files, (changes) => {
      message = questionCommitMessage({
        question: q,
        changes: { added: rel(changes.added), modified: rel(changes.modified), removed: rel(changes.removed) },
        isNew,
        movedFrom,
        folder: folder.slice(cfg.baseFolder ? cfg.baseFolder.length + 1 : 0),
      });
      return message;
    }, inQuestion);
    await this.markSynced(q, folder);
    if (!result) return null;
    return this.recordCommit(result, 'question', message, [q.id]);
  }

  private async markSynced(q: Question, folder: string): Promise<void> {
    const ts = this.now().toISOString();
    await db.transaction('rw', db.questions, db.syncJobs, async () => {
      const current = await db.questions.get(q.id);
      if (!current) return;
      const unchangedSinceRead = current.updatedAt === q.updatedAt;
      await db.questions.update(q.id, {
        sync: { state: unchangedSinceRead ? 'synced' : 'pending', remotePath: folder, lastSyncedAt: ts, lastError: null },
      });
      await db.syncJobs.delete(q.id);
    });
  }

  async markFailed(q: Question, error: string): Promise<void> {
    const now = this.now();
    await db.transaction('rw', db.questions, db.syncJobs, async () => {
      const job = await db.syncJobs.get(q.id);
      const tries = (job?.tries ?? 0) + 1;
      const delay = BACKOFF_STEPS_MS[Math.min(tries - 1, BACKOFF_STEPS_MS.length - 1)]!;
      const jitter = Math.floor(delay * 0.2 * Math.random());
      await db.syncJobs.put({
        id: q.id,
        questionId: q.id,
        state: 'failed',
        tries,
        nextRunAt: new Date(now.getTime() + delay + jitter).toISOString(),
        lastError: error,
        createdAt: job?.createdAt ?? now.toISOString(),
      });
      await db.questions.update(q.id, { sync: { ...q.sync, state: 'error', lastError: error } });
    });
  }

  async processRemovals(): Promise<GithubCommit[]> {
    const out: GithubCommit[] = [];
    for (const r of await db.remoteDeletions.toArray()) {
      const files = new Map<string, string | null>();
      for (const path of this.remote.files.keys()) {
        if (path.startsWith(`${r.remotePath}/`) && isManagedFile(path.slice(r.remotePath.length + 1))) files.set(path, null);
      }
      delete this.remote.index[r.questionId];
      if (files.size) files.set(this.indexPath, this.indexFile());
      let message = '';
      const result = await this.commitFiles(files, () => (message = removalCommitMessage({ title: r.title, platformId: r.platformId, platformLabel: null }, r.remotePath)));
      if (result) out.push(await this.recordCommit(result, 'removal', message, [r.questionId]));
      await db.remoteDeletions.delete(r.id);
    }
    return out;
  }

  async syncAnalytics(): Promise<GithubCommit | null> {
    const build = this.deps.analyticsFiles;
    if (!build) return null;
    const rel = await build();
    if (!rel || rel.size === 0) return null;
    const base = this.deps.config.baseFolder;
    const readme = rel.get('README.md');
    const readmeSha = this.remote.files.get(withBase(base, 'README.md'));
    if (readme !== undefined && readmeSha) {
      // Someone else's README (e.g. a project README): write the portfolio next to it instead.
      const existing = await this.deps.client.getBlobText(this.owner, this.repo, readmeSha);
      if (!existing.includes(README_MARKER)) {
        rel.delete('README.md');
        rel.set('PORTFOLIO.md', readme);
      }
    }
    const files = new Map<string, string | null>([...rel].map(([p, c]) => [withBase(base, p), c]));
    let message = '';
    const result = await this.commitFiles(files, (changes) => {
      const all = [...changes.added, ...changes.modified].map((p) => (base ? p.slice(base.length + 1) : p));
      const readmeOnly = all.every((p) => p === 'README.md' || p === 'PORTFOLIO.md');
      return (message = analyticsCommitMessage(this.now(), all, readmeOnly));
      // Only a change in the recorded numbers justifies a commit; the README and
      // heatmaps (whose window moves with the calendar) ride along with one.
    }, (p) => p.endsWith('.json'));
    if (!result) return null;
    const kind = message.startsWith('docs: update portfolio README') ? 'readme' : 'analytics';
    return this.recordCommit(result, kind, message, []);
  }

  /** Questions due for sync: changed locally and not waiting out a backoff. */
  static async dueQuestions(now: Date): Promise<Question[]> {
    const candidates = await db.questions.where('sync.state').anyOf('local_only', 'pending', 'error').toArray();
    const jobs = new Map((await db.syncJobs.toArray()).map((j) => [j.questionId, j]));
    return candidates
      .filter((q) => {
        const job = jobs.get(q.id);
        return !job || new Date(job.nextRunAt).getTime() <= now.getTime();
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** One full sync run. Stops at the first account-level error (auth, rate limit). */
  async run(opts: { includeAnalytics: boolean; limit?: number }): Promise<SyncReport> {
    const report: SyncReport = { commits: [], synced: 0, unchanged: 0, failed: [], analyticsCommitted: false };
    await this.loadRemote();
    report.commits.push(...(await this.processRemovals()));
    const due = await SyncEngine.dueQuestions(this.now());
    for (const q of due.slice(0, opts.limit ?? 200)) {
      try {
        const commit = await this.syncQuestion(q);
        if (commit) {
          report.commits.push(commit);
          report.synced++;
        } else report.unchanged++;
      } catch (e) {
        if (e instanceof GitHubError && (e.isAuth || e.isRateLimit || e.status === 404 || e.status === 403)) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        await this.markFailed(q, msg);
        report.failed.push({ questionId: q.id, error: msg });
      }
    }
    if (opts.includeAnalytics) {
      const c = await this.syncAnalytics();
      if (c) {
        report.commits.push(c);
        report.analyticsCommitted = true;
      }
    }
    return report;
  }
}
