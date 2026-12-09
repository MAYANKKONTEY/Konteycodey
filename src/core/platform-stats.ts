/**
 * Profile numbers reported by the platforms themselves (not computed from
 * the konteyCodey library). Kept apart from local analytics and always shown
 * with their source and fetch time.
 */
export const STATS_PLATFORMS = ['leetcode', 'codeforces'] as const;
export type StatsPlatform = (typeof STATS_PLATFORMS)[number];

export interface DifficultyCount {
  difficulty: string;
  solved: number;
  /** Questions of that difficulty on the platform, when it says. */
  total: number | null;
}

export interface LeetCodeProfile {
  kind: 'leetcode';
  username: string;
  /** Accepted questions (all difficulties). */
  solved: number;
  totalQuestions: number | null;
  byDifficulty: DifficultyCount[];
  /** LeetCode's overall profile ranking. */
  ranking: number | null;
  /** null when the user has not taken part in a rated contest. */
  contest: { rating: number; attended: number; globalRanking: number | null; topPercentage: number | null } | null;
}

export interface RatingChange {
  contestId: number;
  contestName: string;
  /** ISO time the rating was updated. */
  at: string;
  rank: number;
  oldRating: number;
  newRating: number;
}

export interface CodeforcesProfile {
  kind: 'codeforces';
  handle: string;
  /** null for an unrated account. */
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
  maxRank: string | null;
  /** Rated contests, oldest first. */
  history: RatingChange[];
}

export type PlatformProfile = LeetCodeProfile | CodeforcesProfile;

export interface StoredProfile {
  platform: StatsPlatform;
  /** The handle as the user entered it when this was fetched. */
  handle: string;
  fetchedAt: string;
  source: string;
  profile: PlatformProfile;
}

/** Cached profiles are refreshed when a page shows them and they are older than this. */
export const PROFILE_MAX_AGE_MS = 6 * 3600_000;

export function isStale(fetchedAt: string, now: Date): boolean {
  const t = Date.parse(fetchedAt);
  return !Number.isFinite(t) || now.getTime() - t > PROFILE_MAX_AGE_MS;
}

export const STATS_SOURCES: Record<StatsPlatform, string> = {
  leetcode: "LeetCode's public profile data (leetcode.com/graphql)",
  codeforces: "Codeforces' official API (user.info and user.rating)",
};
