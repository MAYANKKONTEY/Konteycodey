/**
 * Orchestrates sync runs in the background worker: one run at a time,
 * coalesced after edits, retried by alarm after failures, paused on rate
 * limits, and stopped (with a reconnect prompt) when the token is rejected.
 */
import { dayKey } from '../core/analytics';
import { loadSettings, type Settings } from '../core/settings';
import { db } from '../db/database';
import { tokenProvider } from '../github/auth';
import { GitHubClient, GitHubError, type FetchLike } from '../github/client';
import { fetchContributions } from '../github/contributions';
import { SyncEngine, type SyncReport } from '../github/engine';
import { repoAnalyticsFiles } from '../github/repo-analytics';
import { getConfig, getStatus, updateStatus, type GithubConfig } from '../github/store';

const CADENCE_MS: Record<Settings['analyticsCadence'], number | null> = {
  every_sync: 0,
  '6h': 6 * 3600_000,
  daily: 24 * 3600_000,
  manual: null,
};

const CONTRIBUTIONS_TTL_MS = 6 * 3600_000;

let running: Promise<SyncOutcome> | null = null;

export type SyncOutcome =
  | { state: 'not_connected' }
  | { state: 'paused'; until: number }
  | { state: 'done'; report: SyncReport }
  | { state: 'error'; error: string };

export function makeClient(fetchImpl: FetchLike): GitHubClient {
  const tokens = tokenProvider(fetchImpl);
  return new GitHubClient(tokens.get, fetchImpl, tokens.renew);
}

async function analyticsBuilder(config: GithubConfig, now: Date) {
  const [questions, attempts, sessions, events, reviews] = await Promise.all([
    db.questions.toArray(),
    db.attempts.toArray(),
    db.activitySessions.toArray(),
    db.events.toArray(),
    db.reviews.toArray(),
  ]);
  const paths = new Map(questions.filter((q) => q.sync.remotePath).map((q) => [q.id, q.sync.remotePath!]));
  return repoAnalyticsFiles(
    { questions, attempts, sessions, events, reviews },
    { name: config.login, paths, baseFolder: config.baseFolder },
    now,
  );
}

/** Runs a sync unless one is already running (then returns that run). */
export function runSync(opts: { manual: boolean; fetchImpl?: FetchLike; now?: () => Date }): Promise<SyncOutcome> {
  if (running) return running;
  running = doRun(opts).finally(() => {
    running = null;
  });
  return running;
}

async function doRun(opts: { manual: boolean; fetchImpl?: FetchLike; now?: () => Date }): Promise<SyncOutcome> {
  const fetchImpl = opts.fetchImpl ?? ((i, init) => fetch(i, init));
  const now = opts.now ?? (() => new Date());
  const config = await getConfig();
  if (!config) return { state: 'not_connected' };
  const status = await getStatus();
  if (status.needsReconnect && !opts.manual) return { state: 'error', error: status.lastError ?? 'Reconnect GitHub' };
  if (status.pausedUntil && status.pausedUntil > now().getTime() && !opts.manual) return { state: 'paused', until: status.pausedUntil };
  const settings = await loadSettings();
  const cadence = CADENCE_MS[settings.analyticsCadence];
  const sinceAnalytics = status.lastAnalyticsAt ? now().getTime() - new Date(status.lastAnalyticsAt).getTime() : Infinity;
  const includeAnalytics = opts.manual || (cadence !== null && sinceAnalytics >= cadence);

  await updateStatus({ running: true, lastRunAt: now().toISOString() });
  const client = makeClient(fetchImpl);
  const engine = new SyncEngine({ client, config, now, analyticsFiles: () => analyticsBuilder(config, now()) });
  try {
    const report = await engine.run({ includeAnalytics });
    await updateStatus({
      running: false,
      lastSuccessAt: now().toISOString(),
      lastError: report.failed.length ? `${report.failed.length} question(s) failed: ${report.failed[0]!.error}` : null,
      needsReconnect: false,
      pausedUntil: null,
      rateLimitRemaining: client.rate.remaining,
      ...(includeAnalytics ? { lastAnalyticsAt: now().toISOString() } : {}),
    });
    await refreshContributions(client, config, now(), opts.manual).catch(() => undefined);
    return { state: 'done', report };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const patch: Parameters<typeof updateStatus>[0] = { running: false, lastError: message, rateLimitRemaining: client.rate.remaining };
    if (e instanceof GitHubError && e.isAuth) {
      patch.needsReconnect = true;
      patch.lastError = 'GitHub rejected the token (expired or revoked). Reconnect in the GitHub page.';
    } else if (e instanceof GitHubError && e.isRateLimit && e.resetAt) {
      patch.pausedUntil = e.resetAt;
      patch.lastError = `GitHub rate limit reached; sync resumes at ${new Date(e.resetAt).toLocaleTimeString()}.`;
    } else if (e instanceof GitHubError && (e.status === 403 || e.status === 404)) {
      patch.lastError = `${message}. Check that the token can write to ${config.owner}/${config.repo}.`;
    }
    await updateStatus(patch);
    return { state: 'error', error: patch.lastError ?? message };
  }
}

/** GitHub's contribution calendar for the current year, refreshed at most every 6 hours. */
export async function refreshContributions(client: GitHubClient, config: GithubConfig, now: Date, force = false) {
  const status = await getStatus();
  if (!force && status.lastContributionsAt && now.getTime() - new Date(status.lastContributionsAt).getTime() < CONTRIBUTIONS_TTL_MS) return;
  const snapshot = await fetchContributions(client, now.getFullYear(), `${config.owner}/${config.repo}`, now);
  await db.contributionSnapshots.put(snapshot);
  await updateStatus({ lastContributionsAt: now.toISOString() });
  return snapshot;
}

/** Number of questions waiting to be synced (for badges). */
export async function pendingCount(): Promise<number> {
  return db.questions.where('sync.state').anyOf('local_only', 'pending', 'error').count();
}

export const todayKey = () => dayKey(new Date());
