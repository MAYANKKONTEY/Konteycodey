/**
 * Thin client for the GitHub REST and GraphQL endpoints konteyCodey uses.
 * Every request goes to https://api.github.com with the user's token.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Epoch ms when the rate limit resets, if GitHub said so. */
    readonly resetAt: number | null = null,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
  get isAuth() {
    return this.status === 401;
  }
  get isRateLimit() {
    return (this.status === 403 || this.status === 429) && this.resetAt !== null;
  }
  get isNotFastForward() {
    return this.status === 422 || this.status === 409;
  }
}

export interface RepoInfo {
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
  private: boolean;
  fork: boolean;
  /** Null when the repository has no commits yet. */
  empty: boolean;
  canPush: boolean;
  htmlUrl: string;
}

export interface TreeEntry {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
}

export interface NewTreeEntry {
  path: string;
  mode: '100644';
  type: 'blob';
  /** Inline UTF-8 content (GitHub creates the blob), or null to delete the path. */
  content?: string;
  sha?: string | null;
}

export interface RateInfo {
  remaining: number | null;
  resetAt: number | null;
}

export class GitHubClient {
  rate: RateInfo = { remaining: null, resetAt: null };

  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly fetchImpl: FetchLike,
    private readonly onUnauthorized?: () => Promise<boolean>,
  ) {}

  async request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const token = await this.getToken();
    const res = await this.fetchImpl(path.startsWith('https://') ? path : API + path, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
    });
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    this.rate = {
      remaining: remaining === null ? this.rate.remaining : Number(remaining),
      resetAt: reset === null ? this.rate.resetAt : Number(reset) * 1000,
    };
    if (res.status === 401 && !retried && this.onUnauthorized && (await this.onUnauthorized())) {
      return this.request<T>(method, path, body, true);
    }
    if (!res.ok) {
      let message = `GitHub answered ${res.status}`;
      try {
        const err = (await res.json()) as { message?: string };
        if (err.message) message = `GitHub: ${err.message} (${res.status})`;
      } catch {
        // non-JSON error body
      }
      const retryAfter = res.headers.get('retry-after');
      const resetAt =
        res.status === 403 || res.status === 429
          ? retryAfter
            ? Date.now() + Number(retryAfter) * 1000
            : remaining === '0' && reset
              ? Number(reset) * 1000
              : null
          : null;
      throw new GitHubError(message, res.status, resetAt);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  getUser() {
    return this.request<{ login: string; id: number; html_url: string }>('GET', '/user');
  }

  async getRepo(owner: string, repo: string): Promise<RepoInfo> {
    const r = await this.request<{
      full_name: string;
      name: string;
      owner: { login: string };
      default_branch: string;
      private: boolean;
      fork: boolean;
      size: number;
      html_url: string;
      permissions?: { push?: boolean; admin?: boolean };
    }>('GET', `/repos/${enc(owner)}/${enc(repo)}`);
    return {
      fullName: r.full_name,
      owner: r.owner.login,
      name: r.name,
      defaultBranch: r.default_branch,
      private: r.private,
      fork: r.fork,
      empty: r.size === 0,
      canPush: r.permissions?.push ?? r.permissions?.admin ?? false,
      htmlUrl: r.html_url,
    };
  }

  /** Creates a private (by default) repository with an initial README so it has a branch. */
  createRepo(name: string, isPrivate: boolean, description: string) {
    return this.request<{ full_name: string; name: string; owner: { login: string } }>('POST', '/user/repos', {
      name,
      private: isPrivate,
      description,
      auto_init: true,
    });
  }

  listRepos(page = 1) {
    return this.request<Array<{ full_name: string; name: string; owner: { login: string }; private: boolean; fork: boolean; default_branch: string }>>(
      'GET',
      `/user/repos?per_page=100&sort=updated&affiliation=owner&page=${page}`,
    );
  }

  /** Head commit SHA of a branch, or null when the branch does not exist / repo is empty. */
  async getBranchHead(owner: string, repo: string, branch: string): Promise<string | null> {
    try {
      const ref = await this.request<{ object: { sha: string } }>('GET', `/repos/${enc(owner)}/${enc(repo)}/git/ref/heads/${encPath(branch)}`);
      return ref.object.sha;
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 404 || e.status === 409)) return null;
      throw e;
    }
  }

  async getCommitTree(owner: string, repo: string, commitSha: string): Promise<string> {
    const c = await this.request<{ tree: { sha: string } }>('GET', `/repos/${enc(owner)}/${enc(repo)}/git/commits/${commitSha}`);
    return c.tree.sha;
  }

  async getTree(owner: string, repo: string, treeSha: string): Promise<{ entries: TreeEntry[]; truncated: boolean }> {
    const t = await this.request<{ tree: TreeEntry[]; truncated: boolean }>(
      'GET',
      `/repos/${enc(owner)}/${enc(repo)}/git/trees/${treeSha}?recursive=1`,
    );
    return { entries: t.tree, truncated: t.truncated };
  }

  async getBlobText(owner: string, repo: string, sha: string): Promise<string> {
    const b = await this.request<{ content: string; encoding: string }>('GET', `/repos/${enc(owner)}/${enc(repo)}/git/blobs/${sha}`);
    if (b.encoding !== 'base64') return b.content;
    const bin = atob(b.content.replace(/\n/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  async createTree(owner: string, repo: string, baseTree: string | null, entries: NewTreeEntry[]): Promise<string> {
    const t = await this.request<{ sha: string }>('POST', `/repos/${enc(owner)}/${enc(repo)}/git/trees`, {
      ...(baseTree ? { base_tree: baseTree } : {}),
      tree: entries,
    });
    return t.sha;
  }

  async createCommit(owner: string, repo: string, message: string, tree: string, parents: string[]) {
    return this.request<{ sha: string; html_url: string; author: { date: string } }>('POST', `/repos/${enc(owner)}/${enc(repo)}/git/commits`, {
      message,
      tree,
      parents,
    });
  }

  /** Fast-forwards a branch; fails (422) if someone else moved it meanwhile. */
  async updateRef(owner: string, repo: string, branch: string, sha: string): Promise<void> {
    await this.request('PATCH', `/repos/${enc(owner)}/${enc(repo)}/git/refs/heads/${encPath(branch)}`, { sha, force: false });
  }

  async createRef(owner: string, repo: string, branch: string, sha: string): Promise<void> {
    await this.request('POST', `/repos/${enc(owner)}/${enc(repo)}/git/refs`, { ref: `refs/heads/${branch}`, sha });
  }

  /** Creates the first file of an empty repository (the Git Data API needs at least one commit). */
  async putFile(owner: string, repo: string, path: string, content: string, message: string, branch: string) {
    let bin = '';
    for (const byte of new TextEncoder().encode(content)) bin += String.fromCharCode(byte);
    const b64 = btoa(bin);
    return this.request<{ commit: { sha: string; html_url: string } }>('PUT', `/repos/${enc(owner)}/${enc(repo)}/contents/${encPath(path)}`, {
      message,
      content: b64,
      branch,
    });
  }

  /** The GitHub account the commit's author email is linked to (null if none). */
  async getCommitAuthorLogin(owner: string, repo: string, sha: string): Promise<string | null> {
    const c = await this.request<{ author: { login: string } | null }>('GET', `/repos/${enc(owner)}/${enc(repo)}/commits/${sha}`);
    return c.author?.login ?? null;
  }

  async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const r = await this.request<{ data?: T; errors?: Array<{ message: string }> }>('POST', '/graphql', { query, variables });
    if (r.errors?.length) throw new GitHubError(`GitHub GraphQL: ${r.errors[0]!.message}`, 200);
    if (!r.data) throw new GitHubError('GitHub GraphQL returned no data', 200);
    return r.data;
  }
}

const enc = encodeURIComponent;
const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/');
