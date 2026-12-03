import { describe, expect, it } from 'vitest';

import { apiKeyPrincipal, sessionPrincipal, type Principal } from './access.js';
import type { OrganizationMembership } from './settings.js';
import {
  mayReadTask,
  resolveTaskScope,
  TASK_READ_REFUSAL,
  type MembershipStore,
  type TaskScope,
} from './task-access.js';

const OWNER: OrganizationMembership = { role: 'owner', managesPolicy: true, approvesTasks: true };

function session(activeOrganizationId: string | null, admin = false): Principal {
  return sessionPrincipal('ada@example.com', admin, { userId: 'usr_1', activeOrganizationId });
}

function principalOf(kind: 'token' | 'apiKey'): Principal {
  return kind === 'token'
    ? { name: 'release-manager', kind: 'token', modes: ['observe'], admin: false }
    : apiKeyPrincipal('ci-key', { task: ['create'] }, 'org_a');
}

/** A membership store holding the signed-in account's memberships, keyed by Organization. */
function memberships(
  byOrganization: Readonly<Record<string, OrganizationMembership>>,
): MembershipStore {
  return {
    membership: (organizationId, userId) =>
      Promise.resolve(userId === 'usr_1' ? (byOrganization[organizationId] ?? null) : null),
  };
}

function member(organizationId: string, options: { administrator?: boolean } = {}): TaskScope {
  return {
    _tag: 'Member',
    userId: 'usr_1',
    organizationId,
    membership: OWNER,
    administrator: options.administrator ?? false,
  };
}

describe('resolveTaskScope', () => {
  it('scopes a session Member to the active Organization', async () => {
    const result = await resolveTaskScope(session('org_a'), memberships({ org_a: OWNER }));

    expect(result).toEqual({
      _tag: 'Scoped',
      scope: {
        _tag: 'Member',
        userId: 'usr_1',
        organizationId: 'org_a',
        membership: OWNER,
        administrator: false,
      },
    });
  });

  it('marks a session Member who is an app administrator', async () => {
    const result = await resolveTaskScope(session('org_a', true), memberships({ org_a: OWNER }));

    expect(result).toEqual({ _tag: 'Scoped', scope: member('org_a', { administrator: true }) });
  });

  it('scopes a session to Nobody when the account left the active Organization', async () => {
    expect(await resolveTaskScope(session('org_gone'), memberships({}))).toEqual({
      _tag: 'Scoped',
      scope: { _tag: 'Nobody', userId: 'usr_1' },
    });
  });

  it('scopes a session to Nobody when it chose no Organization', async () => {
    expect(await resolveTaskScope(session(null), memberships({ org_a: OWNER }))).toEqual({
      _tag: 'Scoped',
      scope: { _tag: 'Nobody', userId: 'usr_1' },
    });
  });

  it('scopes an app administrator without a valid Organization to Administrator', async () => {
    const expected = { _tag: 'Scoped', scope: { _tag: 'Administrator', userId: 'usr_1' } };

    expect(await resolveTaskScope(session('org_gone', true), memberships({}))).toEqual(expected);
    expect(await resolveTaskScope(session(null, true), memberships({}))).toEqual(expected);
  });

  it('fails closed to Nobody for a non-administrator when no membership store is configured', async () => {
    expect(await resolveTaskScope(session('org_a'), undefined)).toEqual({
      _tag: 'Scoped',
      scope: { _tag: 'Nobody', userId: 'usr_1' },
    });
  });

  it('scopes an app administrator to Administrator when no membership store is configured', async () => {
    expect(await resolveTaskScope(session('org_a', true), undefined)).toEqual({
      _tag: 'Scoped',
      scope: { _tag: 'Administrator', userId: 'usr_1' },
    });
  });

  it('scopes an operator token to every Task', async () => {
    expect(await resolveTaskScope(principalOf('token'), memberships({}))).toEqual({
      _tag: 'Scoped',
      scope: { _tag: 'Operator', name: 'release-manager' },
    });
  });

  it('refuses an organization API key', async () => {
    expect(await resolveTaskScope(principalOf('apiKey'), memberships({}))).toEqual({
      _tag: 'Refused',
      reason: TASK_READ_REFUSAL,
    });
    expect(TASK_READ_REFUSAL).toBe('An organization API key may not read tasks');
  });
});

describe('mayReadTask', () => {
  it('lets an operator read Tasks of every Organization and with none', () => {
    expect(mayReadTask({ _tag: 'Operator', name: 'ops' }, { organizationId: 'org_b' })).toBe(true);
    expect(mayReadTask({ _tag: 'Operator', name: 'ops' }, {})).toBe(true);
  });

  it('lets a Member read only Tasks of the active Organization', () => {
    expect(mayReadTask(member('org_a'), { organizationId: 'org_a' })).toBe(true);
    expect(mayReadTask(member('org_a'), { organizationId: 'org_b' })).toBe(false);
    expect(mayReadTask(member('org_a'), {})).toBe(false);
  });

  it('lets an administrator read Tasks with no Organization', () => {
    expect(mayReadTask({ _tag: 'Administrator', userId: 'u' }, {})).toBe(true);
    expect(mayReadTask({ _tag: 'Administrator', userId: 'u' }, { organizationId: 'org_a' })).toBe(
      false,
    );
    expect(mayReadTask(member('org_a', { administrator: true }), {})).toBe(true);
    expect(mayReadTask(member('org_a', { administrator: true }), { organizationId: 'org_b' })).toBe(
      false,
    );
  });

  it('lets Nobody read no Task', () => {
    expect(mayReadTask({ _tag: 'Nobody', userId: 'u' }, {})).toBe(false);
    expect(mayReadTask({ _tag: 'Nobody', userId: 'u' }, { organizationId: 'org_a' })).toBe(false);
  });
});
