import { describe, expect, it } from 'vitest';
import { projectDocUrl, sharedGithubApp } from '../../src/core/project';

describe('shared GitHub App build config', () => {
  it('is off unless both public values are set and well-formed', () => {
    expect(sharedGithubApp({})).toBeNull();
    expect(sharedGithubApp({ WXT_GITHUB_APP_CLIENT_ID: 'Iv23liABCDEFGH123456' })).toBeNull();
    expect(sharedGithubApp({ WXT_GITHUB_APP_CLIENT_ID: 'short', WXT_GITHUB_APP_SLUG: 'konteycodey' })).toBeNull();
    expect(sharedGithubApp({ WXT_GITHUB_APP_CLIENT_ID: 'Iv23liABCDEFGH123456', WXT_GITHUB_APP_SLUG: 'Bad Slug/../x' })).toBeNull();
  });

  it('builds the install link from the app slug', () => {
    expect(sharedGithubApp({ WXT_GITHUB_APP_CLIENT_ID: ' Iv23liABCDEFGH123456 ', WXT_GITHUB_APP_SLUG: 'konteycodey' })).toEqual({
      clientId: 'Iv23liABCDEFGH123456',
      slug: 'konteycodey',
      installUrl: 'https://github.com/apps/konteycodey/installations/new',
    });
  });

  it('is off in the test build (no variables set)', () => {
    expect(sharedGithubApp()).toBeNull();
  });

  it('links guides on the main branch', () => {
    expect(projectDocUrl('docs/page-samples.md')).toBe('https://github.com/MAYANKKONTEY/Konteycodey/blob/main/docs/page-samples.md');
  });
});
