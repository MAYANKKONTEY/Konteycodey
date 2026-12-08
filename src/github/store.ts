/**
 * GitHub connection state. Non-secret configuration lives in the `settings`
 * table; tokens live in the `secrets` table. Both are in the extension's own
 * IndexedDB, which content scripts cannot read.
 */
import { z } from 'zod';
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
  clientId: z.string().nullable(),
  connectedAt: z.string(),
});
export type GithubConfig = z.infer<typeof GithubConfigSchema>;

export const GithubTokenSchema = z.object({
  accessToken: z.string().min(1),
  /** Epoch ms; null for tokens that do not expire (personal access tokens). */
  expiresAt: z.number().nullable(),
  refreshToken: z.string().nullable(),
  refreshExpiresAt: z.number().nullable(),
});
export type GithubToken = z.infer<typeof GithubTokenSchema>;

export const SyncStatusSchema = z.object({
  running: z.boolean(),
  lastRunAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  lastError: z.string().nullable(),
  /** The connection needs the user's attention (token expired or revoked). */
  needsReconnect: z.boolean(),
  rateLimitRemaining: z.number().nullable(),
  pausedUntil: z.number().nullable(),
  lastAnalyticsAt: z.string().nullable(),
  lastContributionsAt: z.string().nullable(),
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
