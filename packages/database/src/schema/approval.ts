import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * The claim on each Task's one Approval.
 *
 * Task records live in the deployment's KV, which is eventually consistent, so the record cannot
 * make an Approval final. This row can: the primary key lets exactly one caller insert it. The
 * holder writes the Approval to the record, then settles the row, and a settled row is never taken
 * over. An unsettled row older than the claim timeout belonged to a caller that died between the
 * claim and the write, and the next claim takes it over.
 *
 * No foreign key: the Task it names is not a row in this store. Deliberately absent from the
 * `schema` object Better Auth resolves models against: nothing about authentication reads it.
 */
export const approvalClaim = pgTable('approval_claim', {
  taskId: text('task_id').primaryKey(),
  /** Names the holder, so a holder whose claim was taken over cannot settle or release it. */
  token: text('token').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull(),
  /** When the holder recorded the Approval. Null while the claim is in flight. */
  settledAt: timestamp('settled_at', { withTimezone: true }),
});
