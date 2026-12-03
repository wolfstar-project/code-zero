import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { databaseApprovalClaims } from './approvals.js';
import { schema } from './schema/index.js';

const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

/** The same in-memory Postgres, migrated with the checked-in migrations, as `settings.test.ts`. */
const database = drizzle({ schema });

const TIMEOUT_MS = 60_000;
const claims = databaseApprovalClaims(database, TIMEOUT_MS);
const T0 = new Date('2026-12-03T10:00:00.000Z');

function at(offsetMs: number): Date {
  return new Date(T0.getTime() + offsetMs);
}

/** Claim and answer the token, failing the test when the claim was not granted. */
async function claimed(taskId: string, offsetMs = 0): Promise<string> {
  const answer = await claims.claim(taskId, at(offsetMs));
  if (answer._tag !== 'Claimed') throw new Error(`expected a claim on ${taskId}`);
  return answer.token;
}

const HELD = { _tag: 'Held' };

beforeAll(async () => {
  await migrate(database, { migrationsFolder: MIGRATIONS });
}, 60_000);

afterAll(async () => {
  await database.$client.close();
});

describe('databaseApprovalClaims', () => {
  it('grants one claim per Task', async () => {
    await claimed('cz_once');
    await expect(claims.claim('cz_once', at(1_000))).resolves.toEqual(HELD);
    await claimed('cz_other');
  });

  it('grants exactly one of two claims sent at once', async () => {
    const answers = await Promise.all([claims.claim('cz_race', T0), claims.claim('cz_race', T0)]);
    expect(answers.filter((answer) => answer._tag === 'Claimed')).toHaveLength(1);
  });

  it('lets a new caller take over a claim older than the timeout that never settled', async () => {
    await claimed('cz_stale');
    await expect(claims.claim('cz_stale', at(TIMEOUT_MS - 1))).resolves.toEqual(HELD);
    await claimed('cz_stale', TIMEOUT_MS + 1);
    await expect(claims.claim('cz_stale', at(TIMEOUT_MS + 2))).resolves.toEqual(HELD);
  });

  it('never gives up a settled claim, however old', async () => {
    await claims.settle('cz_settled', await claimed('cz_settled'), at(10));
    await expect(claims.claim('cz_settled', at(10 * TIMEOUT_MS))).resolves.toEqual(HELD);
  });

  it('grants a new claim after the holder releases it', async () => {
    await claims.release('cz_release', await claimed('cz_release'));
    await expect(claims.claim('cz_release', at(1))).resolves.toMatchObject({ _tag: 'Claimed' });
  });

  it('ignores a settle or release by a holder whose claim was taken over', async () => {
    const abandoned = await claimed('cz_taken');
    await claimed('cz_taken', TIMEOUT_MS + 1);
    await claims.release('cz_taken', abandoned);
    await claims.settle('cz_taken', abandoned, at(TIMEOUT_MS + 2));
    // The new holder's claim still stands, unsettled, and expires on its own timeout.
    await expect(claims.claim('cz_taken', at(TIMEOUT_MS + 3))).resolves.toEqual(HELD);
    await claimed('cz_taken', 3 * TIMEOUT_MS);
  });
});
