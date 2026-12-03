import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * The claim on each Task's one Approval, and the decision it records.
 *
 * Task records live in the deployment's KV, which is eventually consistent, so the record cannot
 * make an Approval final. This row can: the primary key lets exactly one caller insert it, and the
 * insert records that caller's decision in the same statement. The holder then writes the Approval
 * to the record and settles the row. A recorded decision is final: a later caller never replaces
 * it. If the holder died or failed before it settled, the next caller after the claim timeout takes
 * the claim over and writes the recorded decision, not its own.
 *
 * No foreign key: the Task it names is not a row in this store. Deliberately absent from the
 * `schema` object Better Auth resolves models against: nothing about authentication reads it.
 */
export const approvalClaim = pgTable('approval_claim', {
  taskId: text('task_id').primaryKey(),
  /** Names the holder, so a holder whose claim was taken over cannot settle it. */
  token: text('token').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull(),
  /** When the holder wrote the Approval to the Task record. Null while that write is in flight. */
  settledAt: timestamp('settled_at', { withTimezone: true }),
  /**
   * The recorded decision, `approved` or `rejected`. Null only on a claim made before decisions
   * were recorded here; such a claim may be taken over with a new decision after the timeout.
   */
  decision: text('decision'),
  /** Who decided, already redacted by the caller. */
  actor: text('actor'),
  comment: text('comment'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});
