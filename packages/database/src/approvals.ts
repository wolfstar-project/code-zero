import { randomUUID } from 'node:crypto';

import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

import { approvalClaim } from './schema/approval.js';
import type { Schema } from './schema/index.js';

/** Any Drizzle Postgres client opened on this package's schema, as `settings.ts` accepts one. */
type ApprovalDatabase = PgDatabase<PgQueryResultHKT, Schema>;

/** One decision on a Task, as `@code-zero/api`'s `TaskApproval` holds it. */
export interface RecordedApproval {
  readonly decision: 'approved' | 'rejected';
  readonly actor: string;
  readonly comment: string | null;
  /** An ISO 8601 timestamp. */
  readonly decidedAt: string;
}

/** One attempt to claim a Task's Approval. */
interface ApprovalClaimInput {
  readonly taskId: string;
  /** Names this holder; a later settle must present it. */
  readonly token: string;
  readonly approval: RecordedApproval;
  readonly at: Date;
  /** An unsettled claim made before this moment is abandoned and may be taken over. */
  readonly staleBefore: Date;
}

type ClaimRow = typeof approvalClaim.$inferSelect;

/** Keep the standing column when the row already records a decision, else take the new value. */
function keepRecorded(column: string) {
  return sql.raw(
    `case when "approval_claim"."decision" is null then excluded."${column}" else "approval_claim"."${column}" end`,
  );
}

/**
 * Claim a Task's Approval and record `approval` with it. Answers the row as it now stands, when
 * this caller holds it.
 *
 * One statement, so it is atomic: the insert wins when no claim exists, and the conflict update
 * wins only over an unsettled claim made before `staleBefore`. A takeover keeps a decision the row
 * already records; only a row without one takes the new decision. Two callers at once never both
 * win.
 */
async function claimApproval(
  database: ApprovalDatabase,
  input: ApprovalClaimInput,
): Promise<ClaimRow | undefined> {
  const rows = await database
    .insert(approvalClaim)
    .values({
      taskId: input.taskId,
      token: input.token,
      claimedAt: input.at,
      decision: input.approval.decision,
      actor: input.approval.actor,
      comment: input.approval.comment,
      decidedAt: new Date(input.approval.decidedAt),
    })
    .onConflictDoUpdate({
      target: approvalClaim.taskId,
      set: {
        token: input.token,
        claimedAt: input.at,
        decision: keepRecorded('decision'),
        actor: keepRecorded('actor'),
        comment: keepRecorded('comment'),
        decidedAt: keepRecorded('decided_at'),
      },
      setWhere: sql`${isNull(approvalClaim.settledAt)} and ${lt(approvalClaim.claimedAt, input.staleBefore)}`,
    })
    .returning();
  return rows.find((row) => row.token === input.token);
}

async function standingClaim(
  database: ApprovalDatabase,
  taskId: string,
): Promise<ClaimRow | undefined> {
  const rows = await database
    .select()
    .from(approvalClaim)
    .where(eq(approvalClaim.taskId, taskId))
    .limit(1);
  return rows[0];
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

/** The decision a row records, or null for a claim made before decisions were recorded. */
function recordedApproval(row: ClaimRow): RecordedApproval | null {
  if (row.decision !== 'approved' && row.decision !== 'rejected') return null;
  if (row.actor === null || row.decidedAt === null) return null;
  return {
    decision: row.decision,
    actor: row.actor,
    comment: row.comment,
    decidedAt: row.decidedAt.toISOString(),
  };
}

function sameApproval(left: RecordedApproval, right: RecordedApproval): boolean {
  return (
    left.decision === right.decision &&
    left.actor === right.actor &&
    left.comment === right.comment &&
    Date.parse(left.decidedAt) === Date.parse(right.decidedAt)
  );
}

/** The answer to one claim. */
export type ApprovalClaimAnswer =
  /** This caller holds the claim, and the row records this caller's decision. */
  | { readonly _tag: 'Claimed'; readonly token: string }
  /**
   * The holder recorded `approval` and never settled it. This caller now holds the claim and must
   * write `approval` to the Task, not its own decision.
   */
  | { readonly _tag: 'Abandoned'; readonly token: string; readonly approval: RecordedApproval }
  /** Another caller recorded `approval`. It is final. */
  | { readonly _tag: 'Decided'; readonly approval: RecordedApproval }
  /** Another caller holds a live claim made before decisions were recorded here. */
  | { readonly _tag: 'Held' };

/** Approval claims backed by this store, in the shape `@code-zero/api`'s `ApprovalClaims` takes. */
export interface DatabaseApprovalClaims {
  claim(taskId: string, approval: RecordedApproval, at: Date): Promise<ApprovalClaimAnswer>;
  settle(taskId: string, token: string, at: Date): Promise<void>;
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
    async claim(taskId, approval, at) {
      const token = randomUUID();
      const staleBefore = new Date(at.getTime() - timeoutMs);
      const held = await claimApproval(database, { taskId, token, approval, at, staleBefore });
      if (held) {
        const recorded = recordedApproval(held);
        if (recorded === null || sameApproval(recorded, approval))
          return { _tag: 'Claimed', token };
        return { _tag: 'Abandoned', token, approval: recorded };
      }
      // Lost: the row now names another holder. A row is never deleted, so one stands.
      const standing = await standingClaim(database, taskId);
      const recorded = standing ? recordedApproval(standing) : null;
      return recorded ? { _tag: 'Decided', approval: recorded } : { _tag: 'Held' };
    },
    settle: (taskId, token, at) => settleApproval(database, { taskId, token, at }),
  };
}
