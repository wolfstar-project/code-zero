import type { DashboardTask, InstallationView, SelectedRepositoryView } from '@code-zero/api';
import { describe, expect, it } from 'vitest';

import { repositoryRows } from './rows';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days: number): string => new Date(NOW.getTime() - days * DAY_MS).toISOString();

const INSTALLATION: InstallationView = {
  id: 'inst-1',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};

function repository(overrides: Partial<SelectedRepositoryView> = {}): SelectedRepositoryView {
  return {
    id: 'repo-1',
    installationId: INSTALLATION.id,
    provider: 'github',
    owner: 'acme',
    name: 'app',
    mode: 'observe',
    ...overrides,
  };
}

/** A Task on `owner/repo`, created `createdDaysAgo` days ago and updated `updatedDaysAgo` ago. */
function task(
  id: string,
  subject: { owner: string; repo: string } | null,
  createdDaysAgo: number,
  updatedDaysAgo = createdDaysAgo,
): DashboardTask {
  return {
    id,
    repository: subject === null ? '/srv/checkouts/app' : `${subject.owner}/${subject.repo}`,
    status: 'completed',
    createdAt: ago(createdDaysAgo),
    updatedAt: ago(updatedDaysAgo),
    events: [],
    ...(subject === null
      ? {}
      : {
          subject: {
            _tag: 'PullRequest' as const,
            provider: 'github',
            owner: subject.owner,
            repo: subject.repo,
            number: 1,
            details: null,
          },
        }),
  };
}

describe('repositoryRows', () => {
  it('joins each repository with its last Task and this week’s count', () => {
    const rows = repositoryRows({
      repositories: [repository()],
      installations: [INSTALLATION],
      tasks: [
        task('old', { owner: 'acme', repo: 'app' }, 20),
        task('recent', { owner: 'acme', repo: 'app' }, 2, 1),
        task('other', { owner: 'acme', repo: 'api' }, 1),
      ],
      now: NOW,
    });

    expect(rows).toEqual([
      {
        id: 'repo-1',
        name: 'acme/app',
        mode: 'observe',
        lastTask: { id: 'recent', updatedAt: ago(1) },
        tasksThisWeek: 1,
        installation: 'active',
      },
    ]);
  });

  it('marks a repository whose Installation is suspended or gone', () => {
    const rows = repositoryRows({
      repositories: [
        repository({ id: 'a', name: 'a' }),
        repository({ id: 'b', name: 'b', installationId: 'inst-2' }),
        repository({ id: 'c', name: 'c', installationId: 'inst-gone' }),
      ],
      installations: [
        { ...INSTALLATION, suspended: true },
        { ...INSTALLATION, id: 'inst-2' },
      ],
      tasks: [],
      now: NOW,
    });

    expect(rows.map((row) => [row.name, row.installation])).toEqual([
      ['acme/a', 'suspended'],
      ['acme/b', 'active'],
      ['acme/c', 'missing'],
    ]);
  });

  it('counts no Task without a subject', () => {
    const [row] = repositoryRows({
      repositories: [repository()],
      installations: [INSTALLATION],
      // The checkout path of such a Task even reads like the repository; only a subject matches.
      tasks: [{ ...task('plain', null, 1), repository: 'acme/app' }],
      now: NOW,
    });

    expect(row).toMatchObject({ lastTask: null, tasksThisWeek: 0 });
  });

  it('matches a Task whose owner and repository differ only in case', () => {
    const [row] = repositoryRows({
      repositories: [repository({ owner: 'acme', name: 'app' })],
      installations: [INSTALLATION],
      tasks: [task('upper', { owner: 'Acme', repo: 'App' }, 1)],
      now: NOW,
    });

    expect(row).toMatchObject({ lastTask: { id: 'upper' }, tasksThisWeek: 1 });
  });

  it('counts only Tasks of the last 7 days', () => {
    const [row] = repositoryRows({
      repositories: [repository()],
      installations: [INSTALLATION],
      tasks: [
        task('edge', { owner: 'acme', repo: 'app' }, 7),
        task('inside', { owner: 'acme', repo: 'app' }, 6.9),
        task('outside', { owner: 'acme', repo: 'app' }, 7.1),
      ],
      now: NOW,
    });

    expect(row?.tasksThisWeek).toBe(2);
  });

  it('lists repositories by name', () => {
    const rows = repositoryRows({
      repositories: [
        repository({ id: '2', owner: 'acme', name: 'web' }),
        repository({ id: '1', owner: 'acme', name: 'api' }),
      ],
      installations: [INSTALLATION],
      tasks: [],
      now: NOW,
    });

    expect(rows.map((row) => row.name)).toEqual(['acme/api', 'acme/web']);
  });
});
