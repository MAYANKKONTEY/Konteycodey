/**
 * GitHub connection state. Non-secret configuration lives in the `settings`
 * table; tokens live in the `secrets` table. Both are in the extension's own
 * IndexedDB, which content scripts cannot read.
 */
import * as z from 'zod/mini';
import { db } from '../db/database';

export const GithubConfigSchema = z.object({
  login: z.string(),
  owner: z.string(),
  repo: z.string(),
  branch: z.string(),
  defaultBranch: z.string(),
  /** Folder inside the repository that holds everything ('' = repository root). */
  baseFolder: z.string(),
  private: z.boolean(),
  /** Publish notes.md files (always true for private repositories unless turned off). */
  syncNotes: z.boolean(),
  /** Copy the platform's problem statement into metadata.json. */
  syncDescriptions: z.boolean(),
  authMethod: z.enum(['pat', 'device']),
  /** Public client ID of the user's GitHub App (device flow only). */
  clientId: z.nullable(z.string()),
  connectedAt: z.string(),
});
export type GithubConfig = z.infer<typeof GithubConfigSchema>;

export const GithubTokenSchema = z.object({
  accessToken: z.string().check(z.minLength(1)),
  /** Epoch ms; null for tokens that do not expire (personal access tokens). */
  expiresAt: z.nullable(z.number()),
  refreshToken: z.nullable(z.string()),
  refreshExpiresAt: z.nullable(z.number()),
});
export type GithubToken = z.infer<typeof GithubTokenSchema>;

export const SyncStatusSchema = z.object({
  running: z.boolean(),
  lastRunAt: z.nullable(z.string()),
  lastSuccessAt: z.nullable(z.string()),
  lastError: z.nullable(z.string()),
  /** The connection needs the user's attention (token expired or revoked). */
  needsReconnect: z.boolean(),
  rateLimitRemaining: z.nullable(z.number()),
  pausedUntil: z.nullable(z.number()),
  lastAnalyticsAt: z.nullable(z.string()),
  lastContributionsAt: z.nullable(z.string()),
});
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

const CONFIG_KEY = 'github.config';
const STATUS_KEY = 'github.status';
const TOKEN_KEY = 'github.token';

export const emptyStatus = (): SyncStatus => ({
  running: false,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  needsReconnect: false,
  rateLimitRemaining: null,
  pausedUntil: null,
  lastAnalyticsAt: null,
  lastContributionsAt: null,
});

export async function getConfig(): Promise<GithubConfig | null> {
  const row = await db.settings.get(CONFIG_KEY);
  const parsed = GithubConfigSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : null;
}

export async function saveConfig(config: GithubConfig): Promise<void> {
  await db.settings.put({ key: CONFIG_KEY, value: GithubConfigSchema.parse(config) });
}

export async function getStatus(): Promise<SyncStatus> {
  const row = await db.settings.get(STATUS_KEY);
  const parsed = SyncStatusSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : emptyStatus();
}

export async function updateStatus(patch: Partial<SyncStatus>): Promise<SyncStatus> {
  const next = { ...(await getStatus()), ...patch };
  await db.settings.put({ key: STATUS_KEY, value: next });
  return next;
}

export async function getToken(): Promise<GithubToken | null> {
  const row = await db.secrets.get(TOKEN_KEY);
  const parsed = GithubTokenSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : null;
}

export async function saveToken(token: GithubToken): Promise<void> {
  await db.secrets.put({ key: TOKEN_KEY, value: GithubTokenSchema.parse(token) });
}

/**
 * Forgets the connection locally. Questions keep their remote paths so a
 * reconnect to the same repository continues where it left off.
 */
export async function disconnect(): Promise<void> {
  await db.transaction('rw', db.secrets, db.settings, async () => {
    await db.secrets.delete(TOKEN_KEY);
    await db.settings.delete(CONFIG_KEY);
    await db.settings.delete(STATUS_KEY);
  });
}

const TARGET_KEY = 'github.target';

/**
 * Records where questions are synced. When the repository, branch or base
 * folder changes, every question is queued to be written to the new place
 * (paths and pending removals from the old target no longer apply).
 * Returns true when the target changed.
 */
export async function setSyncTarget(config: Pick<GithubConfig, 'owner' | 'repo' | 'branch' | 'baseFolder'>): Promise<boolean> {
  const target = `${config.owner}/${config.repo}#${config.branch}:${config.baseFolder}`.toLowerCase();
  const row = await db.settings.get(TARGET_KEY);
  if (row?.value === target) return false;
  await db.transaction('rw', [db.questions, db.syncJobs, db.remoteDeletions, db.settings], async () => {
    await db.questions.toCollection().modify((q) => {
      q.sync = { state: 'pending', remotePath: null, lastSyncedAt: null, lastError: null };
    });
    await db.syncJobs.clear();
    await db.remoteDeletions.clear();
    await db.settings.put({ key: TARGET_KEY, value: target });
  });
  return true;
}

/** Queues every synced question for re-rendering (after a change to what is published). */
export async function markAllForResync(): Promise<number> {
  return db.questions.where('sync.state').equals('synced').modify((q) => {
    q.sync = { ...q.sync, state: 'pending' };
  });
}
