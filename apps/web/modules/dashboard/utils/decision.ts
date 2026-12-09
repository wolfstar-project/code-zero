import type { DecisionRefusal, TaskApproval, TaskDetail } from '@code-zero/api';
import { ORPCError } from '@orpc/client';

/** The i18n key of the sentence that says why the controls are disabled, one per refusal. */
export type DecisionReasonKey =
  | 'dashboard.decision.closed.role'
  | 'dashboard.decision.closed.administratorsOnly'
  | 'dashboard.decision.closed.notAwaitingReview';

export type DecisionView =
  | { readonly _tag: 'Open' }
  | { readonly _tag: 'Recorded'; readonly approval: TaskApproval }
  | { readonly _tag: 'Disabled'; readonly reasonKey: DecisionReasonKey }
  /** Not awaiting review and no Approval: there is no bar. */
  | { readonly _tag: 'None' };

const REASON_KEYS: Readonly<Record<DecisionRefusal, DecisionReasonKey>> = {
  role: 'dashboard.decision.closed.role',
  'administrators-only': 'dashboard.decision.closed.administratorsOnly',
  'not-awaiting-review': 'dashboard.decision.closed.notAwaitingReview',
};

/**
 * What the decision bar shows. Reads the whole detail, because `decisionAccess` checks authority
 * before the Approval: a `member` gets `Closed: role` on a decided Task, and the spec asks for the
 * recorded Approval. Order: an `approval` wins; then `Open`; then a Task that does not wait has no
 * bar; the remaining `Closed` answers disable the controls and say why.
 */
export function decisionView(
  detail: Pick<TaskDetail, 'decision' | 'approval' | 'status'>,
): DecisionView {
  if (detail.approval !== undefined) return { _tag: 'Recorded', approval: detail.approval };
  if (detail.decision._tag === 'Open') return { _tag: 'Open' };
  if (detail.status !== 'needs-human') return { _tag: 'None' };
  if (detail.decision._tag === 'Decided')
    return { _tag: 'Recorded', approval: detail.decision.approval };
  return { _tag: 'Disabled', reasonKey: REASON_KEYS[detail.decision.reason] };
}

export type DecisionFailure =
  | 'forbidden'
  | 'gone'
  | 'not-waiting'
  /** A final Approval, or a lost claim; the refetch tells which. */
  | 'conflict'
  /** `NOT_IMPLEMENTED`: the deployment has no atomic Approval claims. */
  | 'unavailable'
  /** The refetch after the call failed: the server may have committed, so nothing is claimed. */
  | 'unconfirmed'
  | 'unknown';

const FAILURES: Readonly<Record<string, DecisionFailure>> = {
  CONFLICT: 'conflict',
  NOT_IMPLEMENTED: 'unavailable',
  PRECONDITION_FAILED: 'not-waiting',
  NOT_FOUND: 'gone',
  FORBIDDEN: 'forbidden',
};

/** Parses what `approvals.decide` threw, once. The server's message is never shown. */
export function decisionFailure(error: unknown): DecisionFailure {
  return error instanceof ORPCError ? (FAILURES[error.code] ?? 'unknown') : 'unknown';
}

/**
 * Whether a failed `tasks.get` means the Task cannot be read: `taskIdInput` refuses an id of more
 * than 128 characters with `BAD_REQUEST`, before any read. Any other failure may be transient.
 */
export function isTaskGone(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'BAD_REQUEST';
}
