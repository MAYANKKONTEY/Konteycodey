import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { getConfig, getStatus, type GithubConfig, type SyncStatus } from '../github/store';

export interface GithubState {
  config: GithubConfig | null;
  status: SyncStatus;
  /** Questions not yet on GitHub (never synced, changed since, or failed). */
  pending: number;
  failed: number;
}

export function useGithub(): GithubState | undefined {
  return useLiveQuery(async () => {
    const [config, status, pending, failed] = await Promise.all([
      getConfig(),
      getStatus(),
      db.questions.where('sync.state').anyOf('local_only', 'pending', 'error').count(),
      db.questions.where('sync.state').equals('error').count(),
    ]);
    return { config, status, pending, failed };
  }, []);
}

export function repoUrl(config: GithubConfig, path?: string | null): string {
  const base = `https://github.com/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  if (!path) return base;
  return `${base}/tree/${encodeURIComponent(config.branch)}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
