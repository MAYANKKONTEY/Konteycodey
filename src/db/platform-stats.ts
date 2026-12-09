/**
 * Cached platform profiles (public data), stored in the extension's own
 * IndexedDB `settings` table. They are not part of backups and are removed
 * by "Delete local data".
 */
import { STATS_SOURCES, type PlatformProfile, type StatsPlatform, type StoredProfile } from '../core/platform-stats';
import { fetchCodeforcesProfile } from '../platforms/api/codeforces';
import type { FetchLike } from '../platforms/api/http';
import { fetchLeetCodeProfile } from '../platforms/api/leetcode';
import { db } from './database';

const keyOf = (platform: StatsPlatform) => `platformStats.${platform}`;

function isStored(v: unknown, platform: StatsPlatform): v is StoredProfile {
  if (!v || typeof v !== 'object') return false;
  const s = v as Partial<StoredProfile>;
  return s.platform === platform && typeof s.handle === 'string' && typeof s.fetchedAt === 'string' && s.profile?.kind === platform;
}

/** The cached profile for this handle, or null (none yet, or cached for another handle). */
export async function getStoredProfile(platform: StatsPlatform, handle: string): Promise<StoredProfile | null> {
  const row = await db.settings.get(keyOf(platform));
  const v = row?.value;
  return isStored(v, platform) && v.handle.toLowerCase() === handle.trim().toLowerCase() ? v : null;
}

export async function refreshProfile(platform: StatsPlatform, handle: string, fetchImpl: FetchLike, now = new Date()): Promise<StoredProfile> {
  const profile: PlatformProfile =
    platform === 'leetcode' ? await fetchLeetCodeProfile(handle, fetchImpl) : await fetchCodeforcesProfile(handle, fetchImpl);
  const stored: StoredProfile = { platform, handle: handle.trim(), fetchedAt: now.toISOString(), source: STATS_SOURCES[platform], profile };
  await db.settings.put({ key: keyOf(platform), value: stored });
  return stored;
}
