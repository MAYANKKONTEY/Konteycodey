/** Where the project lives, for links to its guides. Forks can change this one line. */
export const PROJECT_URL = 'https://github.com/MAYANKKONTEY/Konteycodey';

export const projectDocUrl = (path: string) => `${PROJECT_URL}/blob/main/${path}`;

/**
 * The project's shared GitHub App, if the build has one. Both values are
 * public (a client ID is not a secret; the device flow needs no secret), and
 * they are set at build time from the WXT_GITHUB_APP_CLIENT_ID and
 * WXT_GITHUB_APP_SLUG environment variables. Without them, people connect
 * with a fine-grained token or their own GitHub App, as before.
 */
export interface SharedGithubApp {
  clientId: string;
  slug: string;
  installUrl: string;
}

export function sharedGithubApp(env: Record<string, unknown> = import.meta.env): SharedGithubApp | null {
  const clientId = String(env.WXT_GITHUB_APP_CLIENT_ID ?? '').trim();
  const slug = String(env.WXT_GITHUB_APP_SLUG ?? '').trim();
  if (!/^[A-Za-z0-9._-]{8,64}$/.test(clientId) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) return null;
  return { clientId, slug, installUrl: `https://github.com/apps/${slug}/installations/new` };
}
