import {
  mayReadTask,
  resolveTaskScope,
  sessionPrincipal,
  type MembershipStore,
} from '@code-zero/api';
import { describe, expect, it } from 'vitest';

import { taskMemberships } from '../../server/utils/memberships.js';

/** A store that confirms every membership, so only the composition decides what a session sees. */
const confirmsEveryone: MembershipStore = {
  membership: () => Promise.resolve({ role: 'member', managesPolicy: false, approvesTasks: false }),
};

const ACCOUNT = { userId: 'usr_1', activeOrganizationId: 'org_a' };

async function readable(edition: 'self-hosted' | 'cloud', admin: boolean): Promise<string[]> {
  const resolved = await resolveTaskScope(
    sessionPrincipal('dev@example.test', admin, ACCOUNT),
    taskMemberships(edition, confirmsEveryone),
  );
  if (resolved._tag === 'Refused') throw new Error(resolved.reason);
  const tasks = [{ id: 'cz_a', organizationId: 'org_a' }, { id: 'cz_self' }];
  return tasks.filter((task) => mayReadTask(resolved.scope, task)).map((task) => task.id);
}

describe('taskMemberships', () => {
  it('shows a self-hosted Member who is not an app administrator no Task', async () => {
    await expect(readable('self-hosted', false)).resolves.toEqual([]);
  });

  it('shows a self-hosted app administrator the Tasks with no Organization', async () => {
    await expect(readable('self-hosted', true)).resolves.toEqual(['cz_self']);
  });

  it('shows a Member on the managed cloud the Tasks of the active Organization', async () => {
    await expect(readable('cloud', false)).resolves.toEqual(['cz_a']);
  });
});
