import { randomUUID } from 'node:crypto';

import { and, eq, lt } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

import type { Schema } from './schema/index.js';
import { webhookRefusal } from './schema/webhook-refusal.js';

/** Any Drizzle Postgres client opened on this package's schema, as `settings.ts` accepts one. */
type RefusalDatabase = PgDatabase<PgQueryResultHKT, Schema>;

/** The answer to one claim: this caller records the refusal, or one is recorded in the window. */
export type WebhookRefusalClaimAnswer =
  | { readonly _tag: 'Claimed'; readonly token: string }
  | { readonly _tag: 'Held' };

/** Refusal claims backed by this store, in the shape `@code-zero/api`'s claims take. */
export interface DatabaseWebhookRefusalClaims {
  claim(key: string, at: Date): Promise<WebhookRefusalClaimAnswer>;
  release(key: string, token: string): Promise<void>;
}

/**
 * Webhook refusal claims on the `webhook_refusal` table.
 *
 * `windowMs` is how long one claim stands for every later refusal with the same key. The caller
 * owns that policy; this package only stores it.
 */
export function databaseWebhookRefusalClaims(
  database: RefusalDatabase,
  windowMs: number,
): DatabaseWebhookRefusalClaims {
  return {
    async claim(key, at) {
      const token = randomUUID();
      // One statement, so it is atomic: the insert wins when no claim exists, and the conflict
      // update wins only over a claim older than the window.
      const rows = await database
        .insert(webhookRefusal)
        .values({ key, token, claimedAt: at })
        .onConflictDoUpdate({
          target: webhookRefusal.key,
          set: { token, claimedAt: at },
          setWhere: lt(webhookRefusal.claimedAt, new Date(at.getTime() - windowMs)),
        })
        .returning({ token: webhookRefusal.token });
      return rows.some((row) => row.token === token)
        ? { _tag: 'Claimed', token }
        : { _tag: 'Held' };
    },
    async release(key, token) {
      await database
        .delete(webhookRefusal)
        .where(and(eq(webhookRefusal.key, key), eq(webhookRefusal.token, token)));
    },
  };
}
