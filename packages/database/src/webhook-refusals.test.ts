import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { schema } from './schema/index.js';
import { databaseWebhookRefusalClaims } from './webhook-refusals.js';

const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

/** The same in-memory Postgres, migrated with the checked-in migrations, as `settings.test.ts`. */
const database = drizzle({ schema });

const WINDOW_MS = 3_600_000;
const claims = databaseWebhookRefusalClaims(database, WINDOW_MS);
const T0 = new Date('2026-12-03T10:00:00.000Z');
const HELD = { _tag: 'Held' };

function at(offsetMs: number): Date {
  return new Date(T0.getTime() + offsetMs);
}

beforeAll(async () => {
  await migrate(database, { migrationsFolder: MIGRATIONS });
}, 60_000);

afterAll(async () => {
  await database.$client.close();
});

describe('databaseWebhookRefusalClaims', () => {
  it('grants one claim per key within the window, and another after it', async () => {
    await expect(claims.claim('k_once', T0)).resolves.toMatchObject({ _tag: 'Claimed' });
    await expect(claims.claim('k_once', at(WINDOW_MS - 1))).resolves.toEqual(HELD);
    await expect(claims.claim('k_other', T0)).resolves.toMatchObject({ _tag: 'Claimed' });
    await expect(claims.claim('k_once', at(WINDOW_MS + 1))).resolves.toMatchObject({
      _tag: 'Claimed',
    });
    await expect(claims.claim('k_once', at(WINDOW_MS + 2))).resolves.toEqual(HELD);
  });

  it('grants exactly one of two claims sent at once', async () => {
    const answers = await Promise.all([claims.claim('k_race', T0), claims.claim('k_race', T0)]);
    expect(answers.filter((answer) => answer._tag === 'Claimed')).toHaveLength(1);
  });

  it('frees a claim only for the holder that presents its token', async () => {
    const first = await claims.claim('k_release', T0);
    if (first._tag !== 'Claimed') throw new Error('expected a claim');
    await claims.release('k_release', 'another-token');
    await expect(claims.claim('k_release', at(1))).resolves.toEqual(HELD);
    await claims.release('k_release', first.token);
    await expect(claims.claim('k_release', at(2))).resolves.toMatchObject({ _tag: 'Claimed' });
  });
});
