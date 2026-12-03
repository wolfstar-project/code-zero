import { describe, expect, it } from 'vitest';

import { decisionAccess, type DecisionAccess } from './approval-access.js';
import type { StoredTask } from './control-plane.js';
import type { OrganizationMembership } from './settings.js';
import type { TaskScope } from './task-access.js';
import type { TaskApproval } from './types.js';

const OWNER: OrganizationMembership = { role: 'owner', managesPolicy: true, approvesTasks: true };
const MEMBER: OrganizationMembership = {
  role: 'member',
  managesPolicy: false,
  approvesTasks: false,
};

const APPROVAL: TaskApproval = {
  decision: 'approved',
  actor: 'ada@example.com',
  comment: null,
  decidedAt: '2026-12-03T10:00:00.000Z',
};

function memberOf(
  organizationId: string,
  membership: OrganizationMembership,
  administrator = false,
): TaskScope {
  return { _tag: 'Member', userId: 'usr_1', organizationId, membership, administrator };
}

type DecisionTask = Pick<StoredTask, 'status' | 'approval' | 'organizationId'>;

function task(
  status: StoredTask['status'],
  organizationId?: string,
  approval?: TaskApproval,
): DecisionTask {
  return {
    status,
    ...(organizationId === undefined ? {} : { organizationId }),
    ...(approval === undefined ? {} : { approval }),
  };
}

describe('decisionAccess', () => {
  it.each<[string, TaskScope, DecisionTask, DecisionAccess]>([
    [
      'opens to a Member whose role approves Tasks',
      memberOf('org_a', OWNER),
      task('needs-human', 'org_a'),
      { _tag: 'Open' },
    ],
    [
      'closes to a Member whose role does not approve Tasks',
      memberOf('org_a', MEMBER),
      task('needs-human', 'org_a'),
      { _tag: 'Closed', reason: 'role' },
    ],
    [
      'reports the Approval a Task already has',
      memberOf('org_a', OWNER),
      task('needs-human', 'org_a', APPROVAL),
      { _tag: 'Decided', approval: APPROVAL },
    ],
    [
      'closes a Task that is not awaiting review',
      memberOf('org_a', OWNER),
      task('running', 'org_a'),
      { _tag: 'Closed', reason: 'not-awaiting-review' },
    ],
    [
      'closes a Task with no Organization to a Member who is not an app administrator',
      memberOf('org_a', OWNER),
      task('needs-human'),
      { _tag: 'Closed', reason: 'administrators-only' },
    ],
    [
      'opens a Task with no Organization to an app administrator',
      { _tag: 'Administrator', userId: 'usr_1' },
      task('needs-human'),
      { _tag: 'Open' },
    ],
    [
      'opens a Task of any Organization to an operator token',
      { _tag: 'Operator', name: 'release-manager' },
      task('needs-human', 'org_b'),
      { _tag: 'Open' },
    ],
    [
      'opens a Task with no Organization to an operator token',
      { _tag: 'Operator', name: 'release-manager' },
      task('needs-human'),
      { _tag: 'Open' },
    ],
  ])('%s', (_name, scope, decided, expected) => {
    expect(decisionAccess(scope, decided)).toEqual(expected);
  });
});
