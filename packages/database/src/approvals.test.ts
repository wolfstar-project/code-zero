import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { databaseApprovalClaims, type RecordedApproval } from './approvals.js';
import { approvalClaim, schema } from './schema/index.js';

const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

/** The same in-memory Postgres, migrated with the checked-in migrations, as `settings.test.ts`. */
const database = drizzle({ schema });

const TIMEOUT_MS = 60_000;
const claims = databaseApprovalClaims(database, TIMEOUT_MS);
const T0 = new Date('2026-12-03T10:00:00.000Z');

function at(offsetMs: number): Date {
  return new Date(T0.getTime() + offsetMs);
}

function decision(actor: string, offsetMs = 0): RecordedApproval {
  return {
    decision: actor === 'ada' ? 'approved' : 'rejected',
    actor,
    comment: null,
    decidedAt: at(offsetMs).toISOString(),
  };
}

const ADA = decision('ada');

/** Claim with `approval` and answer the token, failing the test when it was not granted. */
async function claimed(taskId: string, offsetMs = 0, approval = ADA): Promise<string> {
  const answer = await claims.claim(taskId, approval, at(offsetMs));
  if (answer._tag !== 'Claimed') throw new Error(`expected a claim on ${taskId}`);
  return answer.token;
}

beforeAll(async () => {
  await migrate(database, { migrationsFolder: MIGRATIONS });
}, 60_000);

afterAll(async () => {
  await database.$client.close();
});

describe('databaseApprovalClaims', () => {
  it('grants one claim per Task and answers the decision it recorded', async () => {
    await claimed('cz_once');
    await expect(claims.claim('cz_once', decision('bob', 1_000), at(1_000))).resolves.toEqual({
      _tag: 'Decided',
      approval: ADA,
    });
    await claimed('cz_other');
  });

  it('grants exactly one of two claims sent at once', async () => {
    const answers = await Promise.all([
      claims.claim('cz_race', ADA, T0),
      claims.claim('cz_race', decision('bob'), T0),
    ]);
    expect(answers.filter((answer) => answer._tag === 'Claimed')).toHaveLength(1);
    expect(answers.filter((answer) => answer._tag === 'Decided')).toHaveLength(1);
  });

  it('hands an unsettled decision older than the timeout to the next caller to write', async () => {
    await claimed('cz_stale');
    const late = await claims.claim(
      'cz_stale',
      decision('bob', TIMEOUT_MS + 1),
      at(TIMEOUT_MS + 1),
    );
    expect(late).toMatchObject({ _tag: 'Abandoned', approval: ADA });
    // The new holder's claim stands for its own timeout, and the decision is still the first.
    await expect(claims.claim('cz_stale', decision('cy'), at(TIMEOUT_MS + 2))).resolves.toEqual({
      _tag: 'Decided',
      approval: ADA,
    });
  });

  it('never gives up a settled claim, however old', async () => {
    await claims.settle('cz_settled', await claimed('cz_settled'), at(10));
    await expect(claims.claim('cz_settled', decision('bob'), at(10 * TIMEOUT_MS))).resolves.toEqual(
      { _tag: 'Decided', approval: ADA },
    );
  });

  it('lets a new decision take over a claim that recorded none, after the timeout', async () => {
    // A claim made before decisions were recorded here, by a caller that never settled it.
    await database
      .insert(approvalClaim)
      .values({ taskId: 'cz_legacy', token: 'old', claimedAt: T0 });
    await expect(claims.claim('cz_legacy', ADA, at(TIMEOUT_MS - 1))).resolves.toEqual({
      _tag: 'Held',
    });
    await claimed('cz_legacy', TIMEOUT_MS + 1);
    await expect(claims.claim('cz_legacy', decision('bob'), at(TIMEOUT_MS + 2))).resolves.toEqual({
      _tag: 'Decided',
      approval: ADA,
    });
  });

  it('ignores a settle by a holder whose claim was taken over', async () => {
    const abandoned = await claimed('cz_taken');
    await claims.claim('cz_taken', decision('bob'), at(TIMEOUT_MS + 1));
    await claims.settle('cz_taken', abandoned, at(TIMEOUT_MS + 2));
    // Still unsettled: the next caller after the new holder's timeout takes it over again.
    await expect(
      claims.claim('cz_taken', decision('cy'), at(3 * TIMEOUT_MS)),
    ).resolves.toMatchObject({ _tag: 'Abandoned', approval: ADA });
  });
});
