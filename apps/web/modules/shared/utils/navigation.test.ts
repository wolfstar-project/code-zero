import type { DashboardOverview } from '@code-zero/api';
import { describe, expect, it } from 'vitest';

import {
  navigationEntries,
  overlayReturnPath,
  parseUserSettingsSection,
  type NavigationKey,
} from './navigation.js';

const ALL: ReadonlySet<NavigationKey> = new Set(['inbox', 'tasks', 'repositories', 'audit']);

function overviewWith(patch: Partial<DashboardOverview>): DashboardOverview {
  return {
    tasks: [],
    active: 0,
    queued: 0,
    awaitingApproval: 0,
    totalTokens: 0,
    costUsd: 0,
    ...patch,
  };
}

function task(id: string): DashboardOverview['tasks'][number] {
  return {
    id,
    repository: 'acme/web',
    status: 'queued',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    events: [],
  };
}

describe('navigationEntries', () => {
  it('counts the Tasks that need the Member on Inbox, in the accent tone', () => {
    const [inbox] = navigationEntries({
      overview: overviewWith({ awaitingApproval: 3 }),
      repositories: 7,
      pages: ALL,
    });
    expect(inbox).toMatchObject({ key: 'inbox', to: '/', count: { value: 3, tone: 'accent' } });
  });

  it('shows the Task total and the repository total in the neutral tone', () => {
    const entries = navigationEntries({
      overview: overviewWith({ tasks: [task('a'), task('b')] }),
      repositories: 7,
      pages: ALL,
    });
    expect(entries.find((entry) => entry.key === 'tasks')?.count).toEqual({
      value: 2,
      tone: 'neutral',
    });
    expect(entries.find((entry) => entry.key === 'repositories')?.count).toEqual({
      value: 7,
      tone: 'neutral',
    });
  });

  it('shows no count for repositories while the deployment has no installation service', () => {
    const entries = navigationEntries({
      overview: overviewWith({}),
      repositories: null,
      pages: ALL,
    });
    expect(entries.find((entry) => entry.key === 'repositories')?.count).toBeNull();
  });

  it('shows no count on Inbox when nothing needs the Member', () => {
    const [inbox] = navigationEntries({
      overview: overviewWith({}),
      repositories: null,
      pages: ALL,
    });
    expect(inbox?.count).toBeNull();
  });

  it('lists only the pages that exist', () => {
    const entries = navigationEntries({
      overview: overviewWith({}),
      repositories: 1,
      pages: new Set<NavigationKey>(['inbox', 'audit']),
    });
    expect(entries.map((entry) => entry.key)).toEqual(['inbox', 'audit']);
  });
});

describe('parseUserSettingsSection', () => {
  it.each(['profile', 'security', 'sessions', 'preferences'])('accepts %s', (section) => {
    expect(parseUserSettingsSection(section)).toBe(section);
  });

  it.each(['billing', '', 'Profile', undefined, null, 7, ['profile'], {}])(
    'answers null for %j',
    (value) => {
      expect(parseUserSettingsSection(value)).toBeNull();
    },
  );
});

describe('overlayReturnPath', () => {
  it.each(['/audit', '/tasks/task-0001?tab=diff', '/organization/members#top'])(
    'returns the same-origin path %s',
    (back) => {
      expect(overlayReturnPath({ back })).toBe(back);
    },
  );

  it.each([
    null,
    {},
    { back: null },
    { back: 42 },
    { back: '' },
    { back: 'audit' },
    { back: 'https://evil.test/' },
    { back: 'http://localhost/audit' },
    { back: '//evil.test' },
    { back: '//evil.test/audit' },
    { back: '/\\evil.test' },
    { back: '\\\\evil.test' },
    { back: '/\t/evil.test' },
    { back: '/\n/evil.test' },
    { back: 'javascript:alert(1)' },
    { back: '/settings/security' },
  ])('answers the Inbox for %j', (state) => {
    expect(overlayReturnPath(state)).toBe('/');
  });
});
