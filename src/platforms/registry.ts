import type { PlatformId } from '../core/model';
import { codechef } from './codechef';
import { codeforces } from './codeforces';
import { hackerrank } from './hackerrank';
import { leetcode } from './leetcode';
import { nextwave } from './nextwave';
import type { PlatformDefinition, UrlAnalysis } from './types';
import { withoutTracking } from './url-utils';

/** Ordered by integration priority (PRD §2.1). */
export const PLATFORMS: readonly PlatformDefinition[] = [nextwave, leetcode, hackerrank, codechef, codeforces];

export const PLATFORM_NAMES: Record<PlatformId, string> = {
  nextwave: 'NextWave',
  leetcode: 'LeetCode',
  hackerrank: 'HackerRank',
  codechef: 'CodeChef',
  codeforces: 'Codeforces',
  other: 'Other',
};

export function parseHttpUrl(raw: string | null | undefined): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function platformForHost(hostname: string): PlatformDefinition | null {
  const host = hostname.toLowerCase();
  return PLATFORMS.find((p) => p.hosts.includes(host)) ?? null;
}

export interface Detection extends UrlAnalysis {
  platformId: PlatformId;
  platform: PlatformDefinition | null;
}

/**
 * Classifies a URL. Unsupported or invalid URLs come back as platform
 * `other`; their canonical URL keeps meaningful query params.
 */
export function detectFromUrl(raw: string | null | undefined): Detection | null {
  const url = parseHttpUrl(raw);
  if (!url) return null;
  const platform = platformForHost(url.hostname);
  if (!platform) {
    return { platformId: 'other', platform: null, isQuestionPage: false, platformQuestionId: null, canonicalUrl: withoutTracking(url) };
  }
  return { platformId: platform.id, platform, ...platform.analyzeUrl(url) };
}
