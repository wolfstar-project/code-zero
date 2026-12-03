import type { StoredTask } from './control-plane.js';
import type { TaskScope } from './task-access.js';
import type { TaskApproval } from './types.js';

/** Why a caller who may read a Task may not decide it. */
export type DecisionRefusal = 'not-awaiting-review' | 'role' | 'administrators-only';

/** Whether a caller may decide a Task now, and why not when the answer is no. */
export type DecisionAccess =
  | { readonly _tag: 'Open' }
  /** An Approval is final: the Task already has one, and no caller may replace it. */
  | { readonly _tag: 'Decided'; readonly approval: TaskApproval }
  | { readonly _tag: 'Closed'; readonly reason: DecisionRefusal };

/** The message each refusal answers with, shared by the router and the audit trail. */
export const DECISION_REFUSAL_MESSAGES: Readonly<Record<DecisionRefusal, string>> = {
  'not-awaiting-review': 'Only tasks awaiting human review can receive an approval decision',
  role: "Deciding requires the owner or admin role in the Task's Organization",
  'administrators-only': 'Only app administrators decide a Task with no Organization',
};

/** The message for a decision on a Task that already has an Approval. */
export const APPROVAL_FINAL_MESSAGE = 'An Approval is final; this Task already has one';

/**
 * Whether a caller with this scope may decide this Task.
 *
 * Call it only for a Task the scope may read (`mayReadTask`); it does not repeat that check. An
 * operator token is an app-administrator credential, so only the Task's own state limits it. Any
 * other caller first needs authority over the Task: the owner or admin role in its Organization,
 * or, for a Task with no Organization, the app administrator role. Then the Task must have no
 * Approval yet and must be awaiting review.
 *
 * Fails closed: `Nobody`, and any scope added later without a rule here, decides no Task.
 */
export function decisionAccess(
  scope: TaskScope,
  task: Pick<StoredTask, 'status' | 'approval' | 'organizationId'>,
): DecisionAccess {
  const authority = decisionAuthority(scope, task.organizationId);
  if (authority !== null) return { _tag: 'Closed', reason: authority };
  if (task.approval !== undefined) return { _tag: 'Decided', approval: task.approval };
  if (task.status !== 'needs-human') return { _tag: 'Closed', reason: 'not-awaiting-review' };
  return { _tag: 'Open' };
}

/** The refusal a scope earns before the Task's state matters, or null when it has authority. */
function decisionAuthority(
  scope: TaskScope,
  organizationId: string | undefined,
): 'role' | 'administrators-only' | null {
  if (scope._tag === 'Operator') return null;
  if (organizationId === undefined)
    return scope._tag === 'Administrator' || (scope._tag === 'Member' && scope.administrator)
      ? null
      : 'administrators-only';
  if (scope._tag === 'Member')
    return scope.organizationId === organizationId && scope.membership.approvesTasks
      ? null
      : 'role';
  return 'role';
}
