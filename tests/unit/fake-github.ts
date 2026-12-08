/**
 * In-memory stand-in for the GitHub REST/GraphQL endpoints konteyCodey
 * uses. Blob IDs are real Git blob SHA-1s (same algorithm as GitHub), so
 * no-op detection is exercised for real. Never talks to the network.
 */
import { gitBlobSha } from '../../src/github/blob';

interface Commit {
  sha: string;
  tree: string;
  parents: string[];
  message: string;
  authorLogin: string | null;
  date: string;
}

export interface FakeGitHubOptions {
  login?: string;
  owner?: string;
  repo?: string;
  defaultBranch?: string;
  empty?: boolean;
  /** Whether commits get linked to the login (author email verified). */
  linkAuthor?: boolean;
  isPrivate?: boolean;
}

let counter = 0;
const fakeSha = (prefix: string) => (prefix + (++counter).toString(16)).padEnd(40, '0').slice(0, 40);

export class FakeGitHub {
  readonly login: string;
  readonly owner: string;
  readonly repo: string;
  readonly defaultBranch: string;
  blobs = new Map<string, string>();
  trees = new Map<string, Map<string, string>>();
  commits = new Map<string, Commit>();
  refs = new Map<string, string>();
  calls: string[] = [];
  linkAuthor: boolean;
  isPrivate: boolean;
  /** Set to make the next ref update fail as if someone pushed meanwhile. */
  raceOnce = false;
  /** Status to return for every request (simulates outages/auth errors). */
  failWith: { status: number; headers?: Record<string, string> } | null = null;
  token = 'test-token';
  contributionDays: Array<{ date: string; contributionCount: number }> = [];

  constructor(opts: FakeGitHubOptions = {}) {
    this.login = opts.login ?? 'octo';
    this.owner = opts.owner ?? this.login;
    this.repo = opts.repo ?? 'practice';
    this.defaultBranch = opts.defaultBranch ?? 'main';
    this.linkAuthor = opts.linkAuthor ?? true;
    this.isPrivate = opts.isPrivate ?? true;
    if (!opts.empty) {
      const tree = fakeSha('a');
      this.trees.set(tree, new Map());
      const sha = fakeSha('c');
      this.commits.set(sha, { sha, tree, parents: [], message: 'Initial commit', authorLogin: this.login, date: new Date().toISOString() });
      this.refs.set(this.defaultBranch, sha);
    }
  }

  /** Files at the head of a branch: path → content. */
  files(branch = this.defaultBranch): Map<string, string> {
    const head = this.refs.get(branch);
    if (!head) return new Map();
    const tree = this.trees.get(this.commits.get(head)!.tree)!;
    return new Map([...tree].map(([p, sha]) => [p, this.blobs.get(sha)!]));
  }

  commitLog(branch = this.defaultBranch): Commit[] {
    const out: Commit[] = [];
    let sha = this.refs.get(branch);
    while (sha) {
      const c = this.commits.get(sha)!;
      out.push(c);
      sha = c.parents[0];
    }
    return out;
  }

  /** Simulates someone else pushing a file. */
  async externalPush(path: string, content: string, branch = this.defaultBranch) {
    const head = this.refs.get(branch)!;
    const base = this.trees.get(this.commits.get(head)!.tree)!;
    const sha = await gitBlobSha(content);
    this.blobs.set(sha, content);
    const tree = fakeSha('a');
    this.trees.set(tree, new Map([...base, [path, sha]]));
    const c = fakeSha('c');
    this.commits.set(c, { sha: c, tree, parents: [head], message: 'external', authorLogin: 'someone', date: new Date().toISOString() });
    this.refs.set(branch, c);
  }

  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const method = (init.method ?? 'GET').toUpperCase();
    this.calls.push(`${method} ${url.pathname}`);
    const res = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
      new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '4999', ...headers } });
    if (this.failWith) return res(this.failWith.status, { message: 'Simulated failure' }, this.failWith.headers);
    const auth = new Headers(init.headers).get('authorization');
    if (auth !== `Bearer ${this.token}`) return res(401, { message: 'Bad credentials' });
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const p = url.pathname;
    const repoPrefix = `/repos/${this.owner}/${this.repo}`;

    if (p === '/user' && method === 'GET') return res(200, { login: this.login, id: 1, html_url: `https://github.com/${this.login}` });
    if (p === '/graphql' && method === 'POST') return res(200, this.graphql());
    if (!p.startsWith(repoPrefix)) return res(404, { message: 'Not Found' });
    const rest = p.slice(repoPrefix.length);

    if (rest === '' && method === 'GET') {
      return res(200, {
        full_name: `${this.owner}/${this.repo}`,
        name: this.repo,
        owner: { login: this.owner },
        default_branch: this.defaultBranch,
        private: this.isPrivate,
        fork: false,
        size: this.refs.size === 0 ? 0 : 1,
        html_url: `https://github.com/${this.owner}/${this.repo}`,
        permissions: { push: true },
      });
    }
    let m: RegExpExecArray | null;
    if ((m = /^\/git\/ref\/heads\/(.+)$/.exec(rest)) && method === 'GET') {
      if (this.refs.size === 0) return res(409, { message: 'Git Repository is empty.' });
      const sha = this.refs.get(decodeURIComponent(m[1]!));
      return sha ? res(200, { object: { sha } }) : res(404, { message: 'Not Found' });
    }
    if ((m = /^\/git\/commits\/([0-9a-f]+)$/.exec(rest)) && method === 'GET') {
      const c = this.commits.get(m[1]!);
      return c ? res(200, { sha: c.sha, tree: { sha: c.tree } }) : res(404, {});
    }
    if ((m = /^\/git\/trees\/([0-9a-f]+)$/.exec(rest)) && method === 'GET') {
      const t = this.trees.get(m[1]!);
      if (!t) return res(404, {});
      return res(200, { sha: m[1], truncated: false, tree: [...t].map(([path, sha]) => ({ path, mode: '100644', type: 'blob', sha })) });
    }
    if ((m = /^\/git\/blobs\/([0-9a-f]+)$/.exec(rest)) && method === 'GET') {
      const content = this.blobs.get(m[1]!);
      if (content === undefined) return res(404, {});
      return res(200, { content: Buffer.from(content, 'utf8').toString('base64'), encoding: 'base64' });
    }
    if (rest === '/git/trees' && method === 'POST') {
      const base = body.base_tree ? this.trees.get(String(body.base_tree)) : new Map<string, string>();
      if (!base) return res(422, { message: 'base_tree not found' });
      const next = new Map(base);
      for (const e of body.tree as Array<{ path: string; content?: string; sha?: string | null }>) {
        if (e.sha === null) next.delete(e.path);
        else if (e.content !== undefined) {
          const sha = await gitBlobSha(e.content);
          this.blobs.set(sha, e.content);
          next.set(e.path, sha);
        } else if (e.sha) next.set(e.path, e.sha);
      }
      const sha = fakeSha('a');
      this.trees.set(sha, next);
      return res(201, { sha });
    }
    if (rest === '/git/commits' && method === 'POST') {
      const sha = fakeSha('c');
      const date = new Date().toISOString();
      this.commits.set(sha, {
        sha,
        tree: String(body.tree),
        parents: (body.parents as string[]) ?? [],
        message: String(body.message),
        authorLogin: this.linkAuthor ? this.login : null,
        date,
      });
      return res(201, { sha, html_url: `https://github.com/${this.owner}/${this.repo}/commit/${sha}`, author: { date } });
    }
    if ((m = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === 'PATCH') {
      const branch = decodeURIComponent(m[1]!);
      const current = this.refs.get(branch);
      const next = this.commits.get(String(body.sha));
      if (!current || !next) return res(422, { message: 'Reference does not exist' });
      if (this.raceOnce) {
        this.raceOnce = false;
        await this.externalPush('OTHER.md', 'someone else was here\n', branch);
        return res(422, { message: 'Update is not a fast forward' });
      }
      if (next.parents[0] !== current) return res(422, { message: 'Update is not a fast forward' });
      this.refs.set(branch, next.sha);
      return res(200, { object: { sha: next.sha } });
    }
    if (rest === '/git/refs' && method === 'POST') {
      const ref = String(body.ref).replace('refs/heads/', '');
      this.refs.set(ref, String(body.sha));
      return res(201, {});
    }
    if ((m = /^\/contents\/(.+)$/.exec(rest)) && method === 'PUT') {
      const path = decodeURIComponent(m[1]!);
      const content = Buffer.from(String(body.content), 'base64').toString('utf8');
      const sha = await gitBlobSha(content);
      this.blobs.set(sha, content);
      const tree = fakeSha('a');
      this.trees.set(tree, new Map([[path, sha]]));
      const c = fakeSha('c');
      this.commits.set(c, { sha: c, tree, parents: [], message: String(body.message), authorLogin: this.login, date: new Date().toISOString() });
      this.refs.set(String(body.branch ?? this.defaultBranch), c);
      return res(201, { commit: { sha: c, html_url: '' } });
    }
    if ((m = /^\/commits\/([0-9a-f]+)$/.exec(rest)) && method === 'GET') {
      const c = this.commits.get(m[1]!);
      return c ? res(200, { sha: c.sha, author: c.authorLogin ? { login: c.authorLogin } : null }) : res(404, {});
    }
    return res(404, { message: `Fake GitHub: no route for ${method} ${p}` });
  };

  private graphql() {
    const total = this.contributionDays.reduce((n, d) => n + d.contributionCount, 0);
    return {
      data: {
        viewer: {
          login: this.login,
          contributionsCollection: {
            totalCommitContributions: total,
            restrictedContributionsCount: 0,
            contributionCalendar: { totalContributions: total, weeks: [{ contributionDays: this.contributionDays }] },
            commitContributionsByRepository: [
              { repository: { nameWithOwner: `${this.owner}/${this.repo}` }, contributions: { totalCount: this.commitLog().length } },
            ],
          },
        },
      },
    };
  }
}
