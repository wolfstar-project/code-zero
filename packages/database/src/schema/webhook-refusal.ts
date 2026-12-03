import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * The claim on each webhook refusal record, one per Installation, repository and reason.
 *
 * A refused delivery answers 200 and creates no Task, and anyone who may comment on a repository
 * can make the provider send more. The audit store lives in the deployment's KV, which has no
 * atomic conditional write, so it cannot tell a repeat from a new refusal. This row can: the
 * primary key lets exactly one caller claim a key, and a claim older than the window may be taken
 * over by the next refusal, which is recorded again.
 *
 * One row per key, so the table grows with the distinct sources of refusals, never with their
 * count. No foreign key: the Installation may be attached to no Organization.
 */
export const webhookRefusal = pgTable('webhook_refusal', {
  /** A digest of the Installation, the repository and the reason. */
  key: text('key').primaryKey(),
  /** Names the holder, so only it can release a claim whose record was not written. */
  token: text('token').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull(),
});
