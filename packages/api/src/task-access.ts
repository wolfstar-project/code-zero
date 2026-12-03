import type { Principal } from './access.js';
import type { OrganizationMembership } from './settings.js';

/**
 * The memberships the store holds right now, read before a Task scope is decided.
 *
 * A session remembers the Organization it last acted in, not whether its account still belongs
 * there, so the scope asks the store rather than trusting the claim.
 */
export interface MembershipStore {
  membership(organizationId: string, userId: string): Promise<OrganizationMembership | null>;
}

/** Which stored Tasks a caller may read. */
export type TaskScope =
  | {
      /** A session whose account belongs to its active Organization: that Organization's Tasks. */
      readonly _tag: 'Member';
      readonly userId: string;
      readonly organizationId: string;
      readonly membership: OrganizationMembership;
      /** An app administrator also reads the Tasks that belong to no Organization. */
      readonly administrator: boolean;
    }
  /** An app administrator's session outside a valid Organization: the Tasks with none. */
  | { readonly _tag: 'Administrator'; readonly userId: string }
  /** An operator token, an app-administrator credential: every Task. */
  | { readonly _tag: 'Operator'; readonly name: string }
  /** A session that may read no Task. */
  | { readonly _tag: 'Nobody'; readonly userId: string };

/** The outcome of resolving a caller's Task scope. A refusal is expected, so it is a value. */
export type TaskScopeResult =
  | { readonly _tag: 'Scoped'; readonly scope: TaskScope }
  | { readonly _tag: 'Refused'; readonly reason: string };

/**
 * Why an organization API key is refused a Task read.
 *
 * A key is a credential pasted into one Organization's CI secret. No caller reads Tasks with one:
 * `tasks.create` already answers with the finished result.
 */
export const TASK_READ_REFUSAL = 'An organization API key may not read tasks';

/**
 * Resolve which Tasks a principal may read.
 *
 * An operator token reads every Task. An organization API key is refused. A session reads the Tasks
 * of its active Organization, once the store confirms the account still belongs there. A session of
 * an app administrator also reads the Tasks with no Organization, and reads only those when it has
 * no valid Organization. Any other session reads nothing.
 *
 * Without a membership store no membership can be confirmed, so a non-administrator fails closed to
 * `Nobody`, and an app administrator keeps the administrator scope.
 */
export async function resolveTaskScope(
  principal: Principal,
  memberships: MembershipStore | undefined,
): Promise<TaskScopeResult> {
  if (principal.kind === 'token')
    return { _tag: 'Scoped', scope: { _tag: 'Operator', name: principal.name } };
  if (principal.kind === 'apiKey') return { _tag: 'Refused', reason: TASK_READ_REFUSAL };

  // A session principal built without an account has no user id; its name is the only identity.
  const userId = principal.account?.userId ?? principal.name;
  const organizationId = principal.account?.activeOrganizationId ?? null;
  const membership =
    memberships && organizationId !== null
      ? await memberships.membership(organizationId, userId)
      : null;
  if (organizationId !== null && membership !== null)
    return {
      _tag: 'Scoped',
      scope: { _tag: 'Member', userId, organizationId, membership, administrator: principal.admin },
    };
  return {
    _tag: 'Scoped',
    scope: principal.admin ? { _tag: 'Administrator', userId } : { _tag: 'Nobody', userId },
  };
}

/**
 * Whether a caller with this scope may read a Task owned by `task.organizationId`, or by none.
 *
 * Fails closed: `Nobody`, and any scope added later without a rule here, reads no Task.
 */
export function mayReadTask(scope: TaskScope, task: { readonly organizationId?: string }): boolean {
  if (scope._tag === 'Operator') return true;
  if (scope._tag === 'Administrator') return task.organizationId === undefined;
  if (scope._tag === 'Member')
    return task.organizationId === undefined
      ? scope.administrator
      : task.organizationId === scope.organizationId;
  return false;
}
