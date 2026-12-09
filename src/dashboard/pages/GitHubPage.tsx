import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { commitStats, dayKey, monthKey, streaks, weekStart } from '../../core/analytics';
import { formatLocalDateTime } from '../../core/format';
import { sharedGithubApp } from '../../core/project';
import { todayKey } from '../../core/heatmap';
import type { GithubCommit } from '../../core/model';
import { db } from '../../db/database';
import { pollDeviceFlow, startDeviceFlow, type DeviceCode } from '../../github/auth';
import { GitHubClient, GitHubError, type FetchLike, type RepoInfo } from '../../github/client';
import { normalizeBaseFolder } from '../../github/paths';
import {
  disconnect,
  markAllForResync,
  saveConfig,
  saveToken,
  setSyncTarget,
  updateStatus,
  type GithubConfig,
  type GithubToken,
} from '../../github/store';
import { GITHUB_HOST_PERMISSIONS } from '../../platforms/hosts';
import { ChartCard, ColumnChart, columnTable, DataTable, Heatmap, heatmapTable, StatTile, type Column } from '../../ui/charts';
import { Badge, Button, Card, ExternalLink, Field, Input, SectionTitle, Select } from '../../ui/components';
import { href } from '../../ui/router';
import { refreshContributionsNow, requestSync } from '../../ui/sync';
import { repoUrl, useGithub, type GithubState } from '../../ui/useGithub';

const fetchImpl: FetchLike = (i, init) => fetch(i, init);
const clientFor = (token: string) => new GitHubClient(async () => token, fetchImpl);

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The project's shared GitHub App, when this build has one (see src/core/project.ts). */
const SHARED_APP = sharedGithubApp();

export function GitHubPage() {
  const gh = useGithub();
  const [reconnecting, setReconnecting] = useState(false);
  if (!gh) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">GitHub</h1>
        <p className="mt-1 text-sm text-muted">
          Your repository is the permanent record: every question becomes files and a meaningful commit. Local data stays the working copy and
          sync queue, so nothing recorded offline is lost.
        </p>
      </header>
      {!gh.config || reconnecting ? (
        <ConnectWizard existing={gh.config} onDone={() => setReconnecting(false)} onCancel={gh.config ? () => setReconnecting(false) : undefined} />
      ) : (
        <Connected gh={gh as GithubState & { config: GithubConfig }} onReconnect={() => setReconnecting(true)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Connect wizard
// ---------------------------------------------------------------------------

type Step = 'permission' | 'auth' | 'repo';

interface Authed {
  token: GithubToken;
  login: string;
  method: GithubConfig['authMethod'];
  clientId: string | null;
}

function ConnectWizard({ existing, onDone, onCancel }: { existing: GithubConfig | null; onDone: () => void; onCancel?: () => void }) {
  const [step, setStep] = useState<Step | null>(null);
  const [authed, setAuthed] = useState<Authed | null>(null);

  useEffect(() => {
    void browser.permissions.contains({ origins: [...GITHUB_HOST_PERMISSIONS] }).then((ok) => setStep(ok ? 'auth' : 'permission'));
  }, []);

  if (!step) return null;
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <ol className="flex gap-4 text-xs text-muted" aria-label="Steps">
        {(['permission', 'auth', 'repo'] as Step[]).map((s, i) => (
          <li key={s} aria-current={step === s ? 'step' : undefined} className={step === s ? 'font-medium text-text' : undefined}>
            {i + 1}. {s === 'permission' ? 'Allow GitHub access' : s === 'auth' ? 'Sign in' : 'Choose repository'}
          </li>
        ))}
      </ol>
      {step === 'permission' && <PermissionStep onGranted={() => setStep('auth')} />}
      {step === 'auth' && (
        <AuthStep
          existing={existing}
          onAuthed={(a) => {
            setAuthed(a);
            setStep('repo');
          }}
        />
      )}
      {step === 'repo' && authed && <RepoStep authed={authed} existing={existing} onDone={onDone} />}
      {onCancel && (
        <div>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

function PermissionStep({ onGranted }: { onGranted: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="p-5">
      <SectionTitle description="konteyCodey only asks for GitHub access when you connect, and you can remove it any time.">Allow access to GitHub</SectionTitle>
      <p className="mb-4 text-sm text-muted">
        Chrome will ask to let konteyCodey talk to <span className="font-mono">api.github.com</span> (to write your repository) and{' '}
        <span className="font-mono">github.com</span> (only for the device sign-in flow). No other sites are added.
      </p>
      <Button
        variant="primary"
        onClick={async () => {
          setError(null);
          try {
            const ok = await browser.permissions.request({ origins: [...GITHUB_HOST_PERMISSIONS] });
            if (ok) onGranted();
            else setError('Access was not granted. konteyCodey cannot sync without it.');
          } catch (e) {
            setError(errorText(e));
          }
        }}
      >
        Allow GitHub access
      </Button>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Card>
  );
}

type AuthChoice = 'shared' | 'pat' | 'device';

function AuthStep({ existing, onAuthed }: { existing: GithubConfig | null; onAuthed: (a: Authed) => void }) {
  const usedShared = !!SHARED_APP && existing?.authMethod === 'device' && existing.clientId === SHARED_APP.clientId;
  const [method, setMethod] = useState<AuthChoice>(usedShared || (!existing && SHARED_APP) ? 'shared' : (existing?.authMethod ?? 'pat'));
  const choice = (m: AuthChoice, label: string) => (
    <Button variant={method === m ? 'primary' : 'secondary'} role="radio" aria-checked={method === m} onClick={() => setMethod(m)}>
      {label}
    </Button>
  );
  return (
    <Card className="p-5">
      <SectionTitle description="konteyCodey has no server and no client secret. Your token is stored only in this browser's extension storage.">Sign in</SectionTitle>
      <div role="radiogroup" aria-label="Sign-in method" className="mb-4 flex flex-wrap gap-2">
        {SHARED_APP && choice('shared', 'Sign in with GitHub (recommended)')}
        {choice('pat', SHARED_APP ? 'Fine-grained token' : 'Fine-grained token (recommended)')}
        {choice('device', 'My own GitHub App')}
      </div>
      {method === 'shared' && SHARED_APP ? (
        <DeviceForm key="shared" initialClientId={SHARED_APP.clientId} shared={SHARED_APP} onAuthed={onAuthed} />
      ) : method === 'device' ? (
        <DeviceForm key="own" initialClientId={existing?.clientId && existing.clientId !== SHARED_APP?.clientId ? existing.clientId : ''} onAuthed={onAuthed} />
      ) : (
        <PatForm onAuthed={onAuthed} />
      )}
    </Card>
  );
}

function PatForm({ onAuthed }: { onAuthed: (a: Authed) => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ol className="list-decimal space-y-1 pl-5 text-muted">
        <li>
          Create the repository for your practice record on GitHub first (for example <span className="font-mono">coding-journey</span>), or use an
          existing one.
        </li>
        <li>
          Open <ExternalLink href="https://github.com/settings/personal-access-tokens/new">GitHub → Fine-grained tokens → Generate new token</ExternalLink>.
        </li>
        <li>
          Repository access: <strong className="text-text">Only select repositories</strong> → that repository. Permissions → Repository:{' '}
          <strong className="text-text">Contents: Read and write</strong> (Metadata: Read is added automatically).
        </li>
        <li>Choose an expiry, generate, and paste the token below.</li>
      </ol>
      <Field label="Token" htmlFor="gh-pat" error={error ?? undefined}>
        <Input
          id="gh-pat"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="github_pat_…"
          value={token}
          onChange={(e) => setToken(e.target.value.trim())}
        />
      </Field>
      <div>
        <Button
          variant="primary"
          disabled={!token || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const user = await clientFor(token).getUser();
              onAuthed({ token: { accessToken: token, expiresAt: null, refreshToken: null, refreshExpiresAt: null }, login: user.login, method: 'pat', clientId: null });
            } catch (e) {
              setError(e instanceof GitHubError && e.isAuth ? 'GitHub rejected this token.' : errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Checking…' : 'Check token'}
        </Button>
      </div>
    </div>
  );
}

function DeviceForm({
  initialClientId,
  shared,
  onAuthed,
}: {
  initialClientId: string;
  /** Signing in through the project's shared app: the client ID is fixed and the install link is shown. */
  shared?: { clientId: string; installUrl: string };
  onAuthed: (a: Authed) => void;
}) {
  const [clientId, setClientId] = useState(initialClientId);
  const [code, setCode] = useState<DeviceCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);
  useEffect(
    () => () => {
      cancelled.current = true;
    },
    [],
  );

  async function start() {
    setError(null);
    cancelled.current = false;
    try {
      const c = await startDeviceFlow(clientId.trim(), fetchImpl);
      setCode(c);
      let interval = c.interval;
      while (!cancelled.current) {
        await new Promise((r) => setTimeout(r, interval * 1000));
        if (cancelled.current) return;
        const r = await pollDeviceFlow(clientId.trim(), c, fetchImpl);
        if (r.state === 'pending') interval = r.interval;
        else if (r.state === 'failed') {
          setError(r.error);
          setCode(null);
          return;
        } else {
          const user = await clientFor(r.token.accessToken).getUser();
          onAuthed({ token: r.token, login: user.login, method: 'device', clientId: clientId.trim() });
          return;
        }
      }
    } catch (e) {
      setError(errorText(e));
      setCode(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      {shared ? (
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>
            Create the repository for your practice record on GitHub first (for example <span className="font-mono">coding-journey</span>,
            private is fine), or use an existing one.
          </li>
          <li>
            <ExternalLink href={shared.installUrl}>Install konteyCodey's GitHub App</ExternalLink> and choose{' '}
            <strong className="text-text">Only select repositories</strong> → that repository. The app can read and write files there and
            nowhere else.
          </li>
          <li>Come back here, click Get sign-in code, and enter the code on GitHub.</li>
        </ol>
      ) : (
        <p className="text-muted">
          For people who prefer their own app: register a GitHub App (Settings → Developer settings → GitHub Apps) with{' '}
          <strong className="text-text">Enable Device Flow</strong> on, Repository permission <strong className="text-text">Contents: Read and write</strong>,
          install it on your practice repository, and paste its public <strong className="text-text">Client ID</strong>. No client secret is needed
          or stored. Setup steps: docs/maintainer.md.
        </p>
      )}
      {!shared && (
        <Field label="Client ID" htmlFor="gh-client">
          <Input id="gh-client" className="font-mono" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Iv23li…" />
        </Field>
      )}
      {code ? (
        <div className="rounded-md border border-border p-4">
          <p className="text-muted">
            Open <ExternalLink href={code.verificationUri}>{code.verificationUri}</ExternalLink> and enter:
          </p>
          <p className="my-2 font-mono text-2xl tracking-widest">{code.userCode}</p>
          <p className="text-xs text-subtle">Waiting for you to approve on GitHub…</p>
          <Button
            size="sm"
            className="mt-2"
            onClick={() => {
              cancelled.current = true;
              setCode(null);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div>
          <Button variant="primary" disabled={!clientId.trim()} onClick={start}>
            Get sign-in code
          </Button>
        </div>
      )}
      {error && <p className="text-danger">{error}</p>}
    </div>
  );
}

function RepoStep({ authed, existing, onDone }: { authed: Authed; existing: GithubConfig | null; onDone: () => void }) {
  const client = useMemo(() => clientFor(authed.token.accessToken), [authed]);
  const [repos, setRepos] = useState<Array<{ full_name: string; private: boolean; fork: boolean }> | null>(null);
  const [mode, setMode] = useState<'pick' | 'create'>('pick');
  const [fullName, setFullName] = useState(existing ? `${existing.owner}/${existing.repo}` : '');
  const [newName, setNewName] = useState('coding-journey');
  const [newPrivate, setNewPrivate] = useState(true);
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const [branch, setBranch] = useState('');
  const [baseFolder, setBaseFolder] = useState(existing?.baseFolder ?? '');
  const [syncNotes, setSyncNotes] = useState(existing?.syncNotes ?? true);
  const [syncDescriptions, setSyncDescriptions] = useState(existing?.syncDescriptions ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const viaSharedApp = !!SHARED_APP && authed.method === 'device' && authed.clientId === SHARED_APP.clientId;
  const loadRepos = () => void client.listRepos().then(setRepos, () => setRepos([]));
  useEffect(loadRepos, [client]);

  async function check(name: string) {
    setError(null);
    setRepo(null);
    const [owner, r] = name.split('/');
    if (!owner || !r) return setError('Use the form owner/repository.');
    setBusy(true);
    try {
      const info = await client.getRepo(owner, r);
      if (!info.canPush)
        setError(
          viaSharedApp
            ? "konteyCodey's GitHub App cannot write to that repository. Install the app on it."
            : 'This token cannot write to that repository. Give it Contents: Read and write on it.',
        );
      setRepo(info);
      setBranch(existing && `${existing.owner}/${existing.repo}`.toLowerCase() === info.fullName.toLowerCase() ? existing.branch : info.defaultBranch);
      if (!existing) setSyncNotes(info.private);
    } catch (e) {
      setError(
        e instanceof GitHubError && e.status === 404
          ? viaSharedApp
            ? "Repository not found, or konteyCodey's GitHub App is not installed on it."
            : 'Repository not found, or this token has no access to it.'
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await client.createRepo(newName.trim(), newPrivate, 'My coding practice, recorded by konteyCodey');
      setMode('pick');
      setFullName(r.full_name);
      await check(r.full_name);
    } catch (e) {
      setError(
        e instanceof GitHubError && (e.status === 403 || e.status === 404)
          ? 'This token cannot create repositories (fine-grained tokens limited to one repository cannot). Create it on GitHub, then pick it here.'
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!repo) return;
    setBusy(true);
    try {
      const config: GithubConfig = {
        login: authed.login,
        owner: repo.owner,
        repo: repo.name,
        branch: branch.trim() || repo.defaultBranch,
        defaultBranch: repo.defaultBranch,
        baseFolder: normalizeBaseFolder(baseFolder),
        private: repo.private,
        syncNotes,
        syncDescriptions,
        authMethod: authed.method,
        clientId: authed.clientId,
        connectedAt: new Date().toISOString(),
      };
      await saveToken(authed.token);
      await saveConfig(config);
      await updateStatus({ needsReconnect: false, lastError: null, pausedUntil: null });
      await setSyncTarget(config);
      void requestSync('manual');
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5 text-sm">
      <SectionTitle description={`Signed in as ${authed.login}. Pick the repository that will hold your practice record.`}>Choose repository</SectionTitle>
      {viaSharedApp ? (
        <p className="text-muted">
          Only repositories where konteyCodey's GitHub App is installed are listed
          {repos ? ` (${repos.length})` : ''}. Missing one?{' '}
          <ExternalLink href={SHARED_APP!.installUrl}>Install the app on it</ExternalLink>, then{' '}
          <button type="button" className="text-accent hover:underline" onClick={loadRepos}>
            refresh the list
          </button>
          .
        </p>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" variant={mode === 'pick' ? 'primary' : 'secondary'} onClick={() => setMode('pick')}>
            Existing repository
          </Button>
          <Button size="sm" variant={mode === 'create' ? 'primary' : 'secondary'} onClick={() => setMode('create')}>
            Create a new one
          </Button>
        </div>
      )}
      {mode === 'pick' ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Repository" htmlFor="gh-repo" className="w-80" hint="owner/name">
            <Input id="gh-repo" list="gh-repos" value={fullName} onChange={(e) => setFullName(e.target.value.trim())} placeholder={`${authed.login}/coding-journey`} />
            <datalist id="gh-repos">
              {repos?.map((r) => (
                <option key={r.full_name} value={r.full_name}>
                  {r.private ? 'private' : 'public'}
                  {r.fork ? ' · fork' : ''}
                </option>
              ))}
            </datalist>
          </Field>
          <Button disabled={!fullName || busy} onClick={() => check(fullName)}>
            {busy ? 'Checking…' : 'Use this repository'}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name" htmlFor="gh-new" className="w-64">
            <Input id="gh-new" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </Field>
          <label className="flex h-8 items-center gap-2">
            <input type="checkbox" checked={newPrivate} onChange={(e) => setNewPrivate(e.target.checked)} /> Private
          </label>
          <Button disabled={!newName.trim() || busy} onClick={create}>
            Create repository
          </Button>
        </div>
      )}

      {repo && (
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <ExternalLink href={repo.htmlUrl}>{repo.fullName}</ExternalLink>
            <Badge>{repo.private ? 'Private' : 'Public'}</Badge>
            {repo.empty && <Badge>Empty — konteyCodey will add the first commit</Badge>}
            {repo.fork && <Badge tone="warning">Fork</Badge>}
          </div>
          {repo.fork && (
            <p className="text-warning">Commits to a fork do not count on your GitHub contribution graph. Use a repository you own that is not a fork.</p>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Branch" htmlFor="gh-branch" hint={`Default branch: ${repo.defaultBranch}`}>
              <Input id="gh-branch" value={branch} onChange={(e) => setBranch(e.target.value.trim())} />
            </Field>
            <Field label="Folder in the repository" htmlFor="gh-base" hint="Leave empty for the repository root. Use a folder if the repository also holds other work.">
              <Input id="gh-base" value={baseFolder} placeholder="(root)" onChange={(e) => setBaseFolder(e.target.value)} />
            </Field>
          </div>
          {branch && branch !== repo.defaultBranch && (
            <p className="text-warning">
              Commits on “{branch}” will not count as GitHub contributions until they reach “{repo.defaultBranch}”.
            </p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs text-muted">What to publish</legend>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={syncNotes} onChange={(e) => setSyncNotes(e.target.checked)} />
              <span>
                Learning notes (<span className="font-mono">notes.md</span>){' '}
                {!repo.private && <span className="text-warning">— this repository is public, so your notes would be public.</span>}
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={syncDescriptions} onChange={(e) => setSyncDescriptions(e.target.checked)} />
              <span>
                Problem statements <span className="text-subtle">— off by default: they are the platform's content and many platforms' terms do not allow republishing.</span>
              </span>
            </label>
          </fieldset>
          <p className="text-xs text-muted">
            Solutions, metadata, attempts and history are always published. Code is uploaded exactly as you stored it. konteyCodey never writes
            outside the chosen folder except <span className="font-mono">README.md</span>, which it only overwrites if it created it.
          </p>
          <div>
            <Button variant="primary" disabled={busy || !repo.canPush} onClick={finish}>
              Connect and sync
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-danger">{error}</p>}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Connected: status, options, contribution dashboard, commit log
// ---------------------------------------------------------------------------

function kindLabel(c: GithubCommit) {
  return { question: 'Question', analytics: 'Analytics', readme: 'README', config: 'Setup', removal: 'Removal' }[c.kind];
}

function Connected({ gh, onReconnect }: { gh: GithubState & { config: GithubConfig }; onReconnect: () => void }) {
  const { config, status } = gh;
  const commits = useLiveQuery(() => db.githubCommits.orderBy('committedAt').reverse().toArray(), []);
  const snapshot = useLiveQuery(
    async () => (await db.contributionSnapshots.where('login').equals(config.login).toArray()).sort((a, b) => b.year - a.year)[0] ?? null,
    [config.login],
  );
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayKey();

  const repoCommits = useMemo(
    () => (commits ?? []).filter((c) => c.repo.toLowerCase() === `${config.owner}/${config.repo}`.toLowerCase()),
    [commits, config.owner, config.repo],
  );
  const stats = useMemo(() => commitStats(repoCommits), [repoCommits]);
  const periods = useMemo(() => {
    const thisWeek = weekStart(today);
    const thisMonth = monthKey(today);
    const thisYear = today.slice(0, 4);
    let day = 0;
    let week = 0;
    let month = 0;
    let year = 0;
    for (const c of repoCommits) {
      const k = dayKey(c.committedAt);
      if (k === today) day++;
      if (k >= thisWeek) week++;
      if (monthKey(k) === thisMonth) month++;
      if (k.startsWith(thisYear)) year++;
    }
    return { day, week, month, year, streak: streaks(new Set(stats.daily.keys()), today) };
  }, [repoCommits, stats, today]);

  const monthly: Column[] = useMemo(() => {
    const out: Column[] = [];
    const d = new Date();
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
      const value = repoCommits.filter((c) => monthKey(dayKey(c.committedAt)) === key).length;
      out.push({
        key,
        label: m.toLocaleDateString(undefined, { month: 'short' }),
        title: m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        value,
        body: `${value} konteyCodey commit${value === 1 ? '' : 's'}`,
      });
    }
    return out;
  }, [repoCommits]);

  async function syncNow() {
    setBusy(true);
    setResult(null);
    const r = (await requestSync('manual')) as
      | { state: 'done'; report: { synced: number; unchanged: number; failed: unknown[]; commits: unknown[] } }
      | { state: string; error?: string }
      | null;
    if (r && 'report' in r) {
      const rep = r.report;
      setResult(
        rep.commits.length
          ? `Made ${rep.commits.length} commit${rep.commits.length === 1 ? '' : 's'}.${rep.failed.length ? ` ${rep.failed.length} failed.` : ''}`
          : `Everything was already up to date.${rep.failed.length ? ` ${rep.failed.length} failed.` : ''}`,
      );
    } else setResult(r && 'error' in r && r.error ? r.error : 'Sync did not run.');
    setBusy(false);
  }

  async function onToggle(patch: Partial<Pick<GithubConfig, 'syncNotes' | 'syncDescriptions'>>) {
    await saveConfig({ ...config, ...patch });
    await markAllForResync();
    void requestSync('change');
  }

  async function onDisconnect() {
    if (!confirm('Disconnect GitHub? Your local library and your repository are not changed. Revoke the token on GitHub as well.')) return;
    await disconnect();
    await browser.permissions.remove({ origins: [...GITHUB_HOST_PERMISSIONS] }).catch(() => false);
  }

  const notCountingReason =
    config.branch !== config.defaultBranch ? `commits go to “${config.branch}”, not the default branch` : null;

  return (
    <>
      {status.needsReconnect && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          <span>{status.lastError ?? 'GitHub rejected the saved token.'} Sync is paused; your changes are queued locally.</span>
          <Button size="sm" variant="primary" onClick={onReconnect}>
            Reconnect
          </Button>
        </div>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <ExternalLink href={repoUrl(config)}>
                {config.owner}/{config.repo}
              </ExternalLink>
              <Badge>{config.private ? 'Private' : 'Public'}</Badge>
              <Badge>{config.branch}</Badge>
              {config.baseFolder && <Badge>/{config.baseFolder}</Badge>}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-xs text-muted md:grid-cols-4">
              <div>
                <dt>Waiting to sync</dt>
                <dd className="text-sm text-text tabular-nums">{gh.pending}</dd>
              </div>
              <div>
                <dt>Failed</dt>
                <dd className="text-sm text-text tabular-nums">{gh.failed}</dd>
              </div>
              <div>
                <dt>Last successful sync</dt>
                <dd className="text-sm text-text">{status.lastSuccessAt ? formatLocalDateTime(status.lastSuccessAt) : 'Never'}</dd>
              </div>
              <div>
                <dt>API calls left this hour</dt>
                <dd className="text-sm text-text tabular-nums">{status.rateLimitRemaining ?? '—'}</dd>
              </div>
            </dl>
            {status.lastError && !status.needsReconnect && <p className="mt-2 text-xs text-danger">{status.lastError}</p>}
            {result && (
              <p role="status" className="mt-2 text-xs text-text">
                {result}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy || status.running} onClick={syncNow}>
              {busy || status.running ? 'Syncing…' : 'Sync now'}
            </Button>
            <Button onClick={() => void refreshContributionsNow()}>Refresh contributions</Button>
          </div>
        </div>
      </Card>

      <section aria-label="Contributions" className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold">Contribution tracking</h2>
          <p className="text-xs text-muted">
            konteyCodey commits are counted from its own log. Whether GitHub counts them on your profile depends on GitHub's rules: default branch,
            not a fork, authored by your account.{notCountingReason && ` Right now ${notCountingReason}.`}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <StatTile label="konteyCodey commits" value={stats.total} sub={`${periods.year} this year`} />
          <StatTile label="Today / this week" value={`${periods.day} / ${periods.week}`} sub={`${periods.month} this month`} />
          <StatTile label="Commit streak" value={`${periods.streak.current}d`} sub={`Longest ${periods.streak.longest}d`} />
          <StatTile label="Questions documented" value={stats.questionsDocumented} sub={`${stats.solutionFilesUploaded} solution files uploaded`} />
          <StatTile label="Files" value={stats.filesAdded} sub={`created · ${stats.filesModified} updated · ${stats.filesRemoved} removed`} />
          <StatTile
            label="May not count"
            value={stats.notCounting}
            sub="off default branch or not linked to you"
            title="Commits GitHub will likely not show on your contribution graph"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ChartCard
          title="GitHub contribution calendar"
          description={
            snapshot
              ? `As GitHub reports it for ${snapshot.year}, across all your repositories · fetched ${formatLocalDateTime(snapshot.fetchedAt)}`
              : 'Not fetched yet. Use “Refresh contributions”.'
          }
          table={snapshot ? heatmapTable(new Map(snapshot.days.map((d) => [d.date, d.count])), today, 'Contributions', 53) : undefined}
        >
          {snapshot ? (
            <>
              <Heatmap
                values={new Map(snapshot.days.map((d) => [d.date, d.count]))}
                end={today}
                weeks={Math.min(53, Math.ceil((Date.now() - new Date(snapshot.year, 0, 1).getTime()) / (7 * 86_400_000)) + 1)}
                unit={(n) => `${n} contribution${n === 1 ? '' : 's'}`}
                label="GitHub contributions"
              />
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted md:grid-cols-4">
                <div>
                  <dt>Total</dt>
                  <dd className="text-sm text-text tabular-nums">{snapshot.totalContributions}</dd>
                </div>
                <div>
                  <dt>Commit contributions</dt>
                  <dd className="text-sm text-text tabular-nums">{snapshot.totalCommitContributions}</dd>
                </div>
                <div>
                  <dt>In {config.repo}</dt>
                  <dd className="text-sm text-text tabular-nums">{snapshot.repoCommitContributions ?? '—'}</dd>
                </div>
                <div>
                  <dt>Private (count only)</dt>
                  <dd className="text-sm text-text tabular-nums">{snapshot.restrictedContributionsCount}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted">No data.</p>
          )}
        </ChartCard>

        <ChartCard title="konteyCodey commits" description="Commits konteyCodey made to this repository, from its own log." table={heatmapTable(stats.daily, today, 'Commits')}>
          <Heatmap values={stats.daily} end={today} unit={(n) => `${n} commit${n === 1 ? '' : 's'}`} label="konteyCodey commits" />
        </ChartCard>
      </div>

      <ChartCard title="Commits per month" description="Last 12 months" table={columnTable(monthly, 'Commits')}>
        <ColumnChart columns={monthly} label="konteyCodey commits per month" />
      </ChartCard>

      <Card className="p-5">
        <SectionTitle description="Every commit konteyCodey made, newest first. Commits are only made when a file actually changed.">Commit log</SectionTitle>
        <div className="max-h-96 overflow-auto">
          <DataTable
            columns={['Message', 'Kind', 'Files', 'Counts?', 'When']}
            rows={repoCommits.slice(0, 200).map((c) => [
              <a key="m" href={c.htmlUrl ?? undefined} target="_blank" rel="noreferrer noopener" className="hover:underline">
                {c.message.split('\n')[0]}
              </a>,
              kindLabel(c),
              `+${c.filesAdded.length} ~${c.filesModified.length} −${c.filesRemoved.length}`,
              !c.onDefaultBranch ? 'No (branch)' : c.linkedToAccount === false ? 'No (author)' : c.linkedToAccount === null ? 'Likely' : 'Yes',
              formatLocalDateTime(c.committedAt),
            ])}
          />
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle description="Changing these re-checks every synced question; only files that actually change are committed.">Publishing</SectionTitle>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={config.syncNotes} onChange={(e) => void onToggle({ syncNotes: e.target.checked })} />
            <span>
              Publish learning notes {!config.private && <span className="text-warning">(public repository)</span>}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={config.syncDescriptions}
              onChange={(e) => void onToggle({ syncDescriptions: e.target.checked })}
            />
            <span>Publish problem statements (check the platform's terms first)</span>
          </label>
          <p className="text-xs text-muted">
            Sync timing and analytics frequency are in <a href={href('/settings')} className="text-accent hover:underline">Settings</a>.
          </p>
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle description="Removes the token and GitHub access from this browser. Your repository and local library stay as they are.">Connection</SectionTitle>
        <p className="mb-3 text-sm text-muted">
          Connected as <span className="text-text">{config.login}</span> with {config.authMethod === 'pat' ? 'a personal access token' : 'your GitHub App'} since{' '}
          {formatLocalDateTime(config.connectedAt)}. After disconnecting, also revoke it on GitHub:{' '}
          <ExternalLink
            href={config.authMethod === 'pat' ? 'https://github.com/settings/personal-access-tokens' : 'https://github.com/settings/apps/authorizations'}
          >
            {config.authMethod === 'pat' ? 'Fine-grained tokens' : 'Authorized GitHub Apps'}
          </ExternalLink>
          .
        </p>
        <div className="flex gap-2">
          <Button onClick={onReconnect}>Change token or repository</Button>
          <Button variant="danger" onClick={onDisconnect}>
            Disconnect
          </Button>
        </div>
      </Card>
    </>
  );
}

