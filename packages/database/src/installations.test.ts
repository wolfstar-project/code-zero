import { fileURLToPath } from 'node:url';

import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  attachInstallation,
  findDeliveryRepository,
  findInstallation,
  findInstallationByExternalId,
  InstallationAlreadyAttachedError,
  InstallationNotFoundError,
  listInstallations,
  listOrganizationRepositories,
  removeInstallation,
  removeOrganizationRepository,
  selectRepositories,
  setInstallationSuspended,
  setOrganizationRepositoryMode,
} from './installations.js';
import {
  forgeInstallation,
  organization,
  organizationRepository,
  schema,
  user,
} from './schema/index.js';

const MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));
const UNSUPPORTED_MODE = /mode/;

/** The same in-memory Postgres, migrated with the checked-in migrations, as `settings.test.ts`. */
const database = drizzle({ schema });

const acme = {
  organizationId: 'org-a',
  externalId: '1001',
  accountLogin: 'acme',
  accountType: 'Organization',
  createdByUserId: 'u-owner',
};

beforeAll(async () => {
  await migrate(database, { migrationsFolder: MIGRATIONS });
  await database.insert(user).values({ id: 'u-owner', name: 'Owner', email: 'owner@example.test' });
  await database.insert(organization).values([
    { id: 'org-a', name: 'A', slug: 'a' },
    { id: 'org-b', name: 'B', slug: 'b' },
  ]);
}, 60_000);

afterAll(async () => {
  await database.$client.close();
});

describe('attachInstallation', () => {
  it('attaches an installation to an organization', async () => {
    const installation = await attachInstallation(database, acme);

    expect(installation).toMatchObject({
      organizationId: 'org-a',
      provider: 'github',
      externalId: '1001',
      accountLogin: 'acme',
      suspended: false,
    });
    await expect(listInstallations(database, 'org-a')).resolves.toHaveLength(1);
  });

  it('is idempotent for the organization that already holds it', async () => {
    const first = await attachInstallation(database, acme);
    const again = await attachInstallation(database, { ...acme, accountLogin: 'acme-renamed' });

    expect(again.id).toBe(first.id);
    expect(again.accountLogin).toBe('acme-renamed');
    await expect(listInstallations(database, 'org-a')).resolves.toHaveLength(1);
  });

  it('refuses an installation another organization already holds', async () => {
    await expect(
      attachInstallation(database, { ...acme, organizationId: 'org-b' }),
    ).rejects.toBeInstanceOf(InstallationAlreadyAttachedError);
    await expect(listInstallations(database, 'org-b')).resolves.toEqual([]);
  });

  it('treats two simultaneous attaches by the same organization as one', async () => {
    const input = { ...acme, externalId: '2002' };

    const [first, second] = await Promise.all([
      attachInstallation(database, input),
      attachInstallation(database, input),
    ]);

    expect(second.id).toBe(first.id);
    await expect(
      listInstallations(database, 'org-a').then((rows) =>
        rows.filter((r) => r.externalId === '2002'),
      ),
    ).resolves.toHaveLength(1);
    await database.delete(forgeInstallation).where(eq(forgeInstallation.id, first.id));
  });

  it('keeps the same external id apart across providers', async () => {
    const other = await attachInstallation(database, {
      ...acme,
      organizationId: 'org-b',
      provider: 'gitlab',
    });

    expect(other.provider).toBe('gitlab');
  });
});

describe('setInstallationSuspended', () => {
  it('records and clears a suspension', async () => {
    await setInstallationSuspended(database, 'github', '1001', true);
    await expect(listInstallations(database, 'org-a')).resolves.toMatchObject([
      { suspended: true },
    ]);

    await setInstallationSuspended(database, 'github', '1001', false);
    await expect(listInstallations(database, 'org-a')).resolves.toMatchObject([
      { suspended: false },
    ]);
  });

  it('ignores an installation it does not know', async () => {
    await expect(setInstallationSuspended(database, 'github', 'nope', true)).resolves.toBe(false);
  });

  it('reports a change once, and keeps the first suspension time on a repeat', async () => {
    const suspendedAt = () =>
      database
        .select({ at: forgeInstallation.suspendedAt })
        .from(forgeInstallation)
        .where(
          and(eq(forgeInstallation.provider, 'github'), eq(forgeInstallation.externalId, '1001')),
        )
        .then(([row]) => row?.at ?? null);

    await expect(setInstallationSuspended(database, 'github', '1001', true)).resolves.toBe(true);
    const first = await suspendedAt();
    expect(first).not.toBeNull();

    await expect(setInstallationSuspended(database, 'github', '1001', true)).resolves.toBe(false);
    expect(await suspendedAt()).toEqual(first);

    await expect(setInstallationSuspended(database, 'github', '1001', false)).resolves.toBe(true);
    await expect(setInstallationSuspended(database, 'github', '1001', false)).resolves.toBe(false);
  });
});

describe('findInstallationByExternalId', () => {
  it('finds an installation by provider and id, and null for an unknown one', async () => {
    await expect(findInstallationByExternalId(database, 'github', '1001')).resolves.toMatchObject({
      organizationId: 'org-a',
      externalId: '1001',
      suspended: false,
    });
    await expect(findInstallationByExternalId(database, 'github', 'nope')).resolves.toBeNull();
    await expect(findInstallationByExternalId(database, 'gitlab', '1001')).resolves.toMatchObject({
      organizationId: 'org-b',
      provider: 'gitlab',
    });
  });
});

describe('selectRepositories', () => {
  const [first, second] = [
    { externalId: '501', owner: 'acme', name: 'api' },
    { externalId: '502', owner: 'acme', name: 'web' },
  ];

  it('selects the chosen repositories in observe mode by default', async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');

    const saved = await selectRepositories(database, {
      organizationId: 'org-a',
      installationId: installation.id,
      repositories: [first, second],
    });

    expect(saved.map((r) => `${r.owner}/${r.name}:${r.mode}`)).toEqual([
      'acme/api:observe',
      'acme/web:observe',
    ]);
  });

  it('updates the mode of a repository that is already selected, without duplicating it', async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');

    await selectRepositories(database, {
      organizationId: 'org-a',
      installationId: installation.id,
      repositories: [{ ...first, mode: 'suggest' }],
    });

    const repositories = await listOrganizationRepositories(database, 'org-a');
    expect(repositories).toHaveLength(2);
    expect(repositories.find((r) => r.name === 'api')?.mode).toBe('suggest');
  });

  it('follows a renamed repository instead of adding a second entry', async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');
    const before = await listOrganizationRepositories(database, 'org-a');

    const [renamed] = await selectRepositories(database, {
      organizationId: 'org-a',
      installationId: installation.id,
      repositories: [{ externalId: '501', owner: 'acme', name: 'backend', mode: 'suggest' }],
    });

    const after = await listOrganizationRepositories(database, 'org-a');
    expect(after).toHaveLength(before.length);
    expect(renamed).toMatchObject({ externalId: '501', name: 'backend', mode: 'suggest' });
    expect(after.filter((r) => r.externalId === '501')).toHaveLength(1);
  });

  it('records the installation the repository was last selected through', async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');
    const reinstalled = await attachInstallation(database, { ...acme, externalId: '1002' });

    const [saved] = await selectRepositories(database, {
      organizationId: 'org-a',
      installationId: reinstalled.id,
      repositories: [{ externalId: '502', owner: 'acme', name: 'web' }],
    });

    expect(saved?.installationId).toBe(reinstalled.id);
    expect(saved?.installationId).not.toBe(installation.id);
  });

  it('reads a stored mode it does not recognise as observe', async () => {
    await database
      .update(organizationRepository)
      .set({ mode: 'fix' })
      .where(eq(organizationRepository.externalId, '502'));

    const repositories = await listOrganizationRepositories(database, 'org-a');

    expect(repositories.find((r) => r.externalId === '502')?.mode).toBe('observe');
  });

  it('refuses a writable mode', async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');

    await expect(
      selectRepositories(database, {
        organizationId: 'org-a',
        installationId: installation.id,
        // oxlint-disable-next-line no-unsafe-type-assertion -- deliberately invalid input under test
        repositories: [{ ...first, mode: 'fix' as 'observe' }],
      }),
    ).rejects.toThrow(UNSUPPORTED_MODE);
  });

  it("refuses an installation that belongs to another organization's account", async () => {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');

    await expect(
      selectRepositories(database, {
        organizationId: 'org-b',
        installationId: installation.id,
        repositories: [first],
      }),
    ).rejects.toBeInstanceOf(InstallationNotFoundError);
    await expect(listOrganizationRepositories(database, 'org-b')).resolves.toEqual([]);
  });
});

describe('removeOrganizationRepository', () => {
  it('removes a repository only from its own organization', async () => {
    const [repository] = await listOrganizationRepositories(database, 'org-a');
    if (!repository) throw new Error('fixture repository missing');

    await expect(removeOrganizationRepository(database, 'org-b', repository.id)).resolves.toBe(
      false,
    );
    await expect(removeOrganizationRepository(database, 'org-a', repository.id)).resolves.toBe(
      true,
    );
    await expect(listOrganizationRepositories(database, 'org-a')).resolves.toHaveLength(1);
  });
});

describe('findDeliveryRepository', () => {
  /** A delivery through installation `9009` of org-b, naming repository `901`. */
  const delivery = {
    provider: 'github',
    installationExternalId: '9009',
    repositoryExternalId: '901',
  };

  it('answers Unattached for an Installation no Organization holds', async () => {
    await expect(findDeliveryRepository(database, delivery)).resolves.toEqual({
      _tag: 'Unattached',
    });
  });

  it('answers Chosen, with its Mode, for a repository the Organization selected', async () => {
    const installation = await attachInstallation(database, {
      ...acme,
      organizationId: 'org-b',
      externalId: '9009',
    });
    await selectRepositories(database, {
      organizationId: 'org-b',
      installationId: installation.id,
      repositories: [{ externalId: '901', owner: 'acme', name: 'chosen', mode: 'suggest' }],
    });

    await expect(findDeliveryRepository(database, delivery)).resolves.toMatchObject({
      _tag: 'Chosen',
      organizationId: 'org-b',
      repository: { externalId: '901', name: 'chosen', mode: 'suggest' },
    });
  });

  it('answers NotChosen for a repository the Organization did not select', async () => {
    await expect(
      findDeliveryRepository(database, { ...delivery, repositoryExternalId: '902' }),
    ).resolves.toEqual({ _tag: 'NotChosen', organizationId: 'org-b' });
  });

  it('answers NotChosen for a repository another Organization selected', async () => {
    const [chosenByA] = await listOrganizationRepositories(database, 'org-a');
    if (!chosenByA) throw new Error('fixture repository missing');

    await expect(
      findDeliveryRepository(database, { ...delivery, repositoryExternalId: chosenByA.externalId }),
    ).resolves.toEqual({ _tag: 'NotChosen', organizationId: 'org-b' });
  });

  it('answers Suspended while the provider reports the Installation suspended', async () => {
    await setInstallationSuspended(database, 'github', '9009', true);

    await expect(findDeliveryRepository(database, delivery)).resolves.toEqual({
      _tag: 'Suspended',
      organizationId: 'org-b',
    });
    await setInstallationSuspended(database, 'github', '9009', false);
  });
});

describe('setOrganizationRepositoryMode', () => {
  async function chosen(externalId: string) {
    const [installation] = await listInstallations(database, 'org-a');
    if (!installation) throw new Error('fixture installation missing');
    const [repository] = await selectRepositories(database, {
      organizationId: 'org-a',
      installationId: installation.id,
      repositories: [{ externalId, owner: 'acme', name: `mode-${externalId}` }],
    });
    if (!repository) throw new Error('fixture repository missing');
    return repository;
  }

  it('changes the Mode of a repository the Organization selected', async () => {
    const repository = await chosen('701');

    await expect(
      setOrganizationRepositoryMode(database, 'org-a', repository.id, 'suggest'),
    ).resolves.toMatchObject({
      previousMode: 'observe',
      repository: { id: repository.id, externalId: '701', mode: 'suggest' },
    });
    const listed = await listOrganizationRepositories(database, 'org-a');
    expect(listed.find((r) => r.id === repository.id)?.mode).toBe('suggest');
  });

  it('answers as the previous Mode the value the row holds when the write happens', async () => {
    const repository = await chosen('704');
    // Another writer changes the row after this caller last read it.
    await database
      .update(organizationRepository)
      .set({ mode: 'suggest' })
      .where(eq(organizationRepository.id, repository.id));

    const change = await setOrganizationRepositoryMode(database, 'org-a', repository.id, 'observe');

    expect(change?.previousMode).toBe('suggest');
    expect(change?.repository.mode).toBe('observe');
    await expect(
      setOrganizationRepositoryMode(database, 'org-a', repository.id, 'suggest'),
    ).resolves.toMatchObject({ previousMode: 'observe', repository: { mode: 'suggest' } });
  });

  it("answers null for another Organization's repository and leaves it unchanged", async () => {
    const repository = await chosen('702');

    await expect(
      setOrganizationRepositoryMode(database, 'org-b', repository.id, 'suggest'),
    ).resolves.toBeNull();
    await expect(
      setOrganizationRepositoryMode(database, 'org-a', 'no-such-repository', 'suggest'),
    ).resolves.toBeNull();
    const listed = await listOrganizationRepositories(database, 'org-a');
    expect(listed.find((r) => r.id === repository.id)?.mode).toBe('observe');
  });

  it('refuses a writable mode', async () => {
    const repository = await chosen('703');

    await expect(
      // oxlint-disable-next-line no-unsafe-type-assertion -- deliberately invalid input under test
      setOrganizationRepositoryMode(database, 'org-a', repository.id, 'fix' as 'observe'),
    ).rejects.toThrow(UNSUPPORTED_MODE);
    const listed = await listOrganizationRepositories(database, 'org-a');
    expect(listed.find((r) => r.id === repository.id)?.mode).toBe('observe');
  });
});

describe('findInstallation', () => {
  it('finds an installation only for the organization that holds it', async () => {
    const installation = await attachInstallation(database, {
      ...acme,
      externalId: '8001',
      accountLogin: 'found',
    });

    await expect(findInstallation(database, 'org-a', installation.id)).resolves.toEqual(
      installation,
    );
    await expect(findInstallation(database, 'org-b', installation.id)).resolves.toBeNull();
    await expect(findInstallation(database, 'org-a', 'no-such-installation')).resolves.toBeNull();
  });
});

describe('removeInstallation', () => {
  it('removes an installation and the repositories selected through it', async () => {
    await database.insert(organization).values({ id: 'org-c', name: 'C', slug: 'c' });
    const installation = await attachInstallation(database, {
      ...acme,
      organizationId: 'org-c',
      externalId: '8101',
      accountLogin: 'removed',
    });
    await selectRepositories(database, {
      organizationId: 'org-c',
      installationId: installation.id,
      repositories: [{ externalId: '9101', owner: 'removed', name: 'app' }],
    });

    await expect(removeInstallation(database, 'github', '8101')).resolves.toBe(true);
    await expect(listInstallations(database, 'org-c')).resolves.toEqual([]);
    await expect(listOrganizationRepositories(database, 'org-c')).resolves.toEqual([]);
  });

  it('answers false for an installation it does not know', async () => {
    await expect(removeInstallation(database, 'github', '8199')).resolves.toBe(false);
  });
});
