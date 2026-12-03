import { randomUUID } from 'node:crypto';

import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

import { approvalClaim } from './schema/approval.js';
import type { Schema } from './schema/index.js';

/** Any Drizzle Postgres client opened on this package's schema, as `settings.ts` accepts one. */
type ApprovalDatabase = PgDatabase<PgQueryResultHKT, Schema>;

/** One attempt to claim a Task's Approval. */
interface ApprovalClaimInput {
  readonly taskId: string;
  /** Names this holder; a later settle or release must present it. */
  readonly token: string;
  readonly at: Date;
  /** An unsettled claim made before this moment is abandoned and may be taken over. */
  readonly staleBefore: Date;
}

/**
 * Claim a Task's Approval. Answers whether this caller now holds it.
 *
 * One statement, so it is atomic: the insert wins when no claim exists, and the conflict update
 * wins only over an unsettled claim made before `staleBefore`. Two callers at once never both win.
 */
async function claimApproval(
  database: ApprovalDatabase,
  input: ApprovalClaimInput,
): Promise<boolean> {
  const rows = await database
    .insert(approvalClaim)
    .values({ taskId: input.taskId, token: input.token, claimedAt: input.at })
    .onConflictDoUpdate({
      target: approvalClaim.taskId,
      set: { token: input.token, claimedAt: input.at, settledAt: null },
      setWhere: sql`${isNull(approvalClaim.settledAt)} and ${lt(approvalClaim.claimedAt, input.staleBefore)}`,
    })
    .returning({ token: approvalClaim.token });
  return rows.some((row) => row.token === input.token);
}

/** Mark a claim as written, so it never expires. Changes nothing unless `token` still holds it. */
async function settleApproval(
  database: ApprovalDatabase,
  input: { readonly taskId: string; readonly token: string; readonly at: Date },
): Promise<void> {
  await database
    .update(approvalClaim)
    .set({ settledAt: input.at })
    .where(and(eq(approvalClaim.taskId, input.taskId), eq(approvalClaim.token, input.token)));
}

/**
 * Drop an unsettled claim after its Approval could not be written.
 *
 * Changes nothing unless `token` still holds it, so a holder whose claim was taken over cannot free
 * the new holder's claim.
 */
async function releaseApproval(
  database: ApprovalDatabase,
  input: { readonly taskId: string; readonly token: string },
): Promise<void> {
  await database
    .delete(approvalClaim)
    .where(
      and(
        eq(approvalClaim.taskId, input.taskId),
        eq(approvalClaim.token, input.token),
        isNull(approvalClaim.settledAt),
      ),
    );
}

/** The answer to one claim: this caller holds it, or another caller does. */
export type ApprovalClaimAnswer =
  | { readonly _tag: 'Claimed'; readonly token: string }
  | { readonly _tag: 'Held' };

/** Approval claims backed by this store, in the shape `@code-zero/api`'s `ApprovalClaims` takes. */
export interface DatabaseApprovalClaims {
  claim(taskId: string, at: Date): Promise<ApprovalClaimAnswer>;
  settle(taskId: string, token: string, at: Date): Promise<void>;
  release(taskId: string, token: string): Promise<void>;
}

/**
 * Approval claims on the `approval_claim` table.
 *
 * `timeoutMs` is how long an unsettled claim stands before the next caller may take it over. The
 * caller owns that policy; this package only stores it.
 */
export function databaseApprovalClaims(
  database: ApprovalDatabase,
  timeoutMs: number,
): DatabaseApprovalClaims {
  return {
    async claim(taskId, at) {
      const token = randomUUID();
      const staleBefore = new Date(at.getTime() - timeoutMs);
      return (await claimApproval(database, { taskId, token, at, staleBefore }))
        ? { _tag: 'Claimed', token }
        : { _tag: 'Held' };
    },
    settle: (taskId, token, at) => settleApproval(database, { taskId, token, at }),
    release: (taskId, token) => releaseApproval(database, { taskId, token }),
  };
}
