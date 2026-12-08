/**
 * GitHub's own contribution numbers (source A in docs/04-github.md), read
 * with GraphQL `viewer.contributionsCollection`. These are GitHub's figures
 * for the whole account, not konteyCodey's; the dashboard keeps them apart
 * from konteyCodey commits (B) and learning activity (C).
 */
import type { ContributionSnapshot } from '../core/model';
import type { GitHubClient } from './client';

const QUERY = `query konteyCodeyContributions($from: DateTime!, $to: DateTime!) {
  viewer {
    login
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories: 100) { repository { nameWithOwner } contributions { totalCount } }
    }
  }
}`;

interface Response {
  viewer: {
    login: string;
    contributionsCollection: {
      totalCommitContributions: number;
      restrictedContributionsCount: number;
      contributionCalendar: { totalContributions: number; weeks: Array<{ contributionDays: Array<{ date: string; contributionCount: number }> }> };
      commitContributionsByRepository: Array<{ repository: { nameWithOwner: string }; contributions: { totalCount: number } }>;
    };
  };
}

export function parseContributions(data: Response, year: number, repoFullName: string, fetchedAt: Date): ContributionSnapshot {
  const c = data.viewer.contributionsCollection;
  const repo = c.commitContributionsByRepository.find((r) => r.repository.nameWithOwner.toLowerCase() === repoFullName.toLowerCase());
  return {
    id: `${data.viewer.login}:${year}`,
    login: data.viewer.login,
    year,
    fetchedAt: fetchedAt.toISOString(),
    totalContributions: c.contributionCalendar.totalContributions,
    totalCommitContributions: c.totalCommitContributions,
    restrictedContributionsCount: c.restrictedContributionsCount,
    // Not listed = GitHub attributes no commit contributions to the repository this year (or it is private and hidden).
    repoCommitContributions: repo ? repo.contributions.totalCount : 0,
    days: c.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
  };
}

export async function fetchContributions(client: GitHubClient, year: number, repoFullName: string, now = new Date()): Promise<ContributionSnapshot> {
  const from = new Date(Date.UTC(year, 0, 1)).toISOString();
  const end = Math.min(Date.UTC(year + 1, 0, 1) - 1000, now.getTime());
  const data = await client.graphql<Response>(QUERY, { from, to: new Date(end).toISOString() });
  return parseContributions(data, year, repoFullName, now);
}
