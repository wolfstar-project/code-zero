import type { MembershipStore } from '@code-zero/api';
import { organizationRoles } from '@code-zero/auth/access';
import type { Edition } from '@code-zero/config';
import { organizationMemberRole } from '@code-zero/database';

import { database } from './database.js';

/**
 * Whether an organization role grants `action` on `resource`.
 *
 * Asked of `@code-zero/auth`'s own role definitions rather than a list of role names, so the
 * organization plugin and this check cannot disagree about who may do what. A membership can hold
 * several comma-separated roles, the way Better Auth stores them; any one that grants the action is
 * enough. An unknown role grants nothing.
 */
export function roleGrants(role: string, resource: string, action: string): boolean {
  return role
    .split(',')
    .map((name) => name.trim())
    .some((name) => {
      const definition = Object.entries(organizationRoles).find(([key]) => key === name)?.[1];
      const statements: Readonly<Record<string, readonly string[] | undefined>> =
        definition?.statements ?? {};
      return statements[resource]?.includes(action) ?? false;
    });
}

/** Organization memberships, read from Postgres on every call. */
export function organizationMemberships(): MembershipStore {
  return {
    async membership(organizationId, userId) {
      const role = await organizationMemberRole(database(), organizationId, userId);
      return role === null
        ? null
        : {
            role,
            managesPolicy: roleGrants(role, 'policy', 'write'),
            approvesTasks: roleGrants(role, 'task', 'approve'),
          };
    },
  };
}

/**
 * The membership store Task reads may ask, on this edition.
 *
 * Only the managed cloud scopes Tasks to an Organization. A self-hosted deployment's Tasks are its
 * own, so it composes no store: a session that is not an app administrator then resolves to no
 * Task scope, whatever Organization it selected, and an app administrator reads the Tasks with no
 * Organization. Taken as an argument, so the rule stays in one place and a test needs no database.
 */
export function taskMemberships(
  edition: Edition,
  memberships: MembershipStore,
): MembershipStore | undefined {
  return edition === 'cloud' ? memberships : undefined;
}
