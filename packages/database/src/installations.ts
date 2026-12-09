import { and, asc, eq, getTableColumns, isNotNull, isNull } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

import type { Schema } from './schema/index.js';
import { forgeInstallation, organizationRepository } from './schema/installation.js';

/** Any Drizzle Postgres client opened on this package's schema, as `settings.ts` accepts one. */
export type InstallationDatabase = PgDatabase<PgQueryResultHKT, Schema>;

/** The modes an organization's repository may be selected with: the two that cannot write. */
export type OrganizationRepositoryMode = 'observe' | 'suggest';

const MODES = new Set<string>(['observe', 'suggest']);

function isMode(value: string): value is OrganizationRepositoryMode {
  return MODES.has(value);
}

/** An installation attached to an organization, as every consumer outside this package sees one. */
export interface InstallationRecord {
  id: string;
  organizationId: string;
  provider: string;
  externalId: string;
  accountLogin: string;
  accountType: string;
  suspended: boolean;
}

/** A repository an organization selected, with the installation that reaches it. */
export interface OrganizationRepositoryRecord {
  id: string;
  organizationId: string;
  installationId: string;
  provider: string;
  externalId: string;
  owner: string;
  name: string;
  mode: OrganizationRepositoryMode;
}

/** What the store knows about the Installation and repository a webhook delivery names. */
export type DeliveryRepositoryLookup =
  /** No Organization holds the Installation. */
  | { readonly _tag: 'Unattached' }
  | { readonly _tag: 'Suspended'; readonly organizationId: string }
  /** The Organization holds the Installation but did not select this repository. */
  | { readonly _tag: 'NotChosen'; readonly organizationId: string }
  | {
      readonly _tag: 'Chosen';
      readonly organizationId: string;
      readonly repository: OrganizationRepositoryRecord;
    };

/** What a caller supplies to attach an installation. The store mints the identity. */
export interface InstallationInput {
  organizationId: string;
  provider?: string;
  externalId: string;
  accountLogin: string;
  accountType: string;
  createdByUserId?: string | null;
}

/** One repository to select. */
export interface RepositorySelection {
  externalId: string;
  owner: string;
  name: string;
  mode?: OrganizationRepositoryMode;
}

/** The installation is already attached to a different organization. */
export class InstallationAlreadyAttachedError extends Error {
  constructor() {
    super('This installation is already attached to another organization');
    this.name = 'InstallationAlreadyAttachedError';
  }
}

/** The installation does not exist, or does not belong to the organization asking. */
export class InstallationNotFoundError extends Error {
  constructor() {
    super('This installation is not attached to the organization');
    this.name = 'InstallationNotFoundError';
  }
}

/**
 * Attach an installation to an organization.
 *
 * Idempotent for the organization that already holds it, so a reloaded callback page changes
 * nothing. Refused when another organization holds it: the unique index is what makes that true
 * under concurrency, and the conflict it raises is translated here rather than left as a driver
 * error nobody can tell apart from a failure.
 */
export async function attachInstallation(
  database: InstallationDatabase,
  input: InstallationInput,
): Promise<InstallationRecord> {
  const provider = input.provider ?? 'github';
  const find = async () => {
    const [row] = await database
      .select()
      .from(forgeInstallation)
      .where(
        and(
          eq(forgeInstallation.provider, provider),
          eq(forgeInstallation.externalId, input.externalId),
        ),
      )
      .limit(1);
    return row;
  };

  const existing = await find();
  if (existing) return refreshInstallation(database, existing, input);

  try {
    const [created] = await database
      .insert(forgeInstallation)
      .values({
        id: globalThis.crypto.randomUUID(),
        organizationId: input.organizationId,
        provider,
        externalId: input.externalId,
        accountLogin: input.accountLogin,
        accountType: input.accountType,
        createdByUserId: input.createdByUserId ?? null,
      })
      .returning();
    if (!created) throw new Error('The installation could not be attached');
    return toInstallation(created);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // A concurrent request attached it between the read above and this insert. Whose it is
    // decides the answer: the same organization attaching twice is the idempotent case, not a
    // conflict.
    const winner = await find();
    if (!winner) throw error;
    return refreshInstallation(database, winner, input);
  }
}

/** Idempotent re-attach for the organization that holds the row; a refusal for anyone else. */
async function refreshInstallation(
  database: InstallationDatabase,
  existing: typeof forgeInstallation.$inferSelect,
  input: InstallationInput,
): Promise<InstallationRecord> {
  if (existing.organizationId !== input.organizationId) {
    throw new InstallationAlreadyAttachedError();
  }
  const [updated] = await database
    .update(forgeInstallation)
    .set({
      accountLogin: input.accountLogin,
      accountType: input.accountType,
      updatedAt: new Date(),
    })
    .where(eq(forgeInstallation.id, existing.id))
    .returning();
  if (!updated) throw new Error('The installation could not be updated');
  return toInstallation(updated);
}

/** The installations an organization has attached, oldest first. */
export async function listInstallations(
  database: InstallationDatabase,
  organizationId: string,
): Promise<InstallationRecord[]> {
  const rows = await database
    .select()
    .from(forgeInstallation)
    .where(eq(forgeInstallation.organizationId, organizationId))
    .orderBy(asc(forgeInstallation.createdAt));
  return rows.map(toInstallation);
}

/** The installation, only when it belongs to the organization asking; null otherwise. */
export async function findInstallation(
  database: InstallationDatabase,
  organizationId: string,
  id: string,
): Promise<InstallationRecord | null> {
  const [row] = await database
    .select()
    .from(forgeInstallation)
    .where(and(eq(forgeInstallation.id, id), eq(forgeInstallation.organizationId, organizationId)))
    .limit(1);
  return row ? toInstallation(row) : null;
}

/**
 * The installation named by the provider's own coordinates, whichever organization holds it; null
 * when nobody attached it. For the provider's webhook, which knows no organization.
 */
export async function findInstallationByExternalId(
  database: InstallationDatabase,
  provider: string,
  externalId: string,
): Promise<InstallationRecord | null> {
  const [row] = await database
    .select()
    .from(forgeInstallation)
    .where(
      and(eq(forgeInstallation.provider, provider), eq(forgeInstallation.externalId, externalId)),
    )
    .limit(1);
  return row ? toInstallation(row) : null;
}

/**
 * Remove an installation the provider reports deleted, with every repository selected through it.
 *
 * Keyed by the provider's coordinates, as `setInstallationSuspended` is. The foreign key cascades
 * to `organization_repository`. Returns whether a row was found.
 */
export async function removeInstallation(
  database: InstallationDatabase,
  provider: string,
  externalId: string,
): Promise<boolean> {
  const rows = await database
    .delete(forgeInstallation)
    .where(
      and(eq(forgeInstallation.provider, provider), eq(forgeInstallation.externalId, externalId)),
    )
    .returning({ id: forgeInstallation.id });
  return rows.length > 0;
}

/**
 * Record that the provider suspended or resumed an installation.
 *
 * Keyed by the provider's coordinates, not the row id, because the provider's webhook names an
 * installation by its own id. Returns whether the state changed. A repeat of the same report, or a
 * report for an installation nobody attached, changes nothing: it keeps the first suspension time
 * and answers false, and neither is an error.
 */
export async function setInstallationSuspended(
  database: InstallationDatabase,
  provider: string,
  externalId: string,
  suspended: boolean,
): Promise<boolean> {
  const rows = await database
    .update(forgeInstallation)
    .set({ suspendedAt: suspended ? new Date() : null, updatedAt: new Date() })
    .where(
      and(
        eq(forgeInstallation.provider, provider),
        eq(forgeInstallation.externalId, externalId),
        suspended
          ? isNull(forgeInstallation.suspendedAt)
          : isNotNull(forgeInstallation.suspendedAt),
      ),
    )
    .returning({ id: forgeInstallation.id });
  return rows.length > 0;
}

/**
 * Select repositories for an organization through one of its installations.
 *
 * The installation is looked up under the organization first, so an id belonging to someone else's
 * installation is indistinguishable from one that does not exist. A repository is identified by the
 * provider's id, so selecting one again, after a rename or through a reinstalled app, updates its
 * coordinates, mode and installation instead of adding a second entry.
 */
export async function selectRepositories(
  database: InstallationDatabase,
  input: {
    organizationId: string;
    installationId: string;
    repositories: readonly RepositorySelection[];
  },
): Promise<OrganizationRepositoryRecord[]> {
  for (const repository of input.repositories) {
    const mode = repository.mode ?? 'observe';
    if (!isMode(mode))
      throw new Error('Unsupported repository mode: only observe and suggest are accepted');
  }

  const [installation] = await database
    .select()
    .from(forgeInstallation)
    .where(
      and(
        eq(forgeInstallation.id, input.installationId),
        eq(forgeInstallation.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!installation) throw new InstallationNotFoundError();

  const saved: OrganizationRepositoryRecord[] = [];
  for (const repository of input.repositories) {
    const mode = repository.mode ?? 'observe';
    const [row] = await database
      .insert(organizationRepository)
      .values({
        id: globalThis.crypto.randomUUID(),
        organizationId: input.organizationId,
        installationId: installation.id,
        provider: installation.provider,
        externalId: repository.externalId,
        owner: repository.owner,
        name: repository.name,
        mode,
      })
      .onConflictDoUpdate({
        target: [
          organizationRepository.organizationId,
          organizationRepository.provider,
          organizationRepository.externalId,
        ],
        set: {
          owner: repository.owner,
          name: repository.name,
          mode,
          installationId: installation.id,
          updatedAt: new Date(),
        },
      })
      .returning();
    if (!row) throw new Error('The repository could not be selected');
    saved.push(toRepository(row));
  }
  return saved;
}

/** The repositories an organization selected, oldest first. */
export async function listOrganizationRepositories(
  database: InstallationDatabase,
  organizationId: string,
): Promise<OrganizationRepositoryRecord[]> {
  const rows = await database
    .select()
    .from(organizationRepository)
    .where(eq(organizationRepository.organizationId, organizationId))
    .orderBy(asc(organizationRepository.createdAt));
  return rows.map(toRepository);
}

/**
 * Find who holds the Installation a webhook delivery came through, and whether it chose the
 * repository the delivery names.
 *
 * Both are matched by the provider's own ids, because that is all a delivery carries. A
 * suspended Installation answers `Suspended` whatever it reaches. A repository counts as chosen
 * only when the Organization that holds the Installation selected it, so a repository another
 * Organization selected is `NotChosen` here.
 */
export async function findDeliveryRepository(
  database: InstallationDatabase,
  input: { provider: string; installationExternalId: string; repositoryExternalId: string },
): Promise<DeliveryRepositoryLookup> {
  const [installation] = await database
    .select({
      organizationId: forgeInstallation.organizationId,
      suspendedAt: forgeInstallation.suspendedAt,
    })
    .from(forgeInstallation)
    .where(
      and(
        eq(forgeInstallation.provider, input.provider),
        eq(forgeInstallation.externalId, input.installationExternalId),
      ),
    )
    .limit(1);
  if (!installation) return { _tag: 'Unattached' };
  const { organizationId } = installation;
  if (installation.suspendedAt !== null) return { _tag: 'Suspended', organizationId };

  const [row] = await database
    .select()
    .from(organizationRepository)
    .where(
      and(
        eq(organizationRepository.organizationId, organizationId),
        eq(organizationRepository.provider, input.provider),
        eq(organizationRepository.externalId, input.repositoryExternalId),
      ),
    )
    .limit(1);
  if (!row) return { _tag: 'NotChosen', organizationId };
  return { _tag: 'Chosen', organizationId, repository: toRepository(row) };
}

/** Remove a selected repository, only from the organization that holds it. */
export async function removeOrganizationRepository(
  database: InstallationDatabase,
  organizationId: string,
  id: string,
): Promise<boolean> {
  const rows = await database
    .delete(organizationRepository)
    .where(
      and(
        eq(organizationRepository.id, id),
        eq(organizationRepository.organizationId, organizationId),
      ),
    )
    .returning({ id: organizationRepository.id });
  return rows.length > 0;
}

/** A Mode change: the repository as written, and the Mode the row held when it was written. */
export interface OrganizationRepositoryModeChange {
  previousMode: OrganizationRepositoryMode;
  repository: OrganizationRepositoryRecord;
}

/**
 * Change the Mode of a selected repository, only in the organization that holds it.
 *
 * Null for an id that does not exist and for one another organization holds alike, so the answer
 * does not reveal which repositories exist. Only the two modes that cannot write are accepted.
 *
 * One statement reads the old Mode and writes the new one. The `old` CTE locks the row, so a
 * concurrent change waits, and the Mode it answers is the one this write replaced.
 */
export async function setOrganizationRepositoryMode(
  database: InstallationDatabase,
  organizationId: string,
  id: string,
  mode: OrganizationRepositoryMode,
): Promise<OrganizationRepositoryModeChange | null> {
  if (!isMode(mode)) {
    throw new Error('Unsupported repository mode: only observe and suggest are accepted');
  }
  const old = database.$with('old').as(
    database
      .select({ id: organizationRepository.id, previousMode: organizationRepository.mode })
      .from(organizationRepository)
      .where(
        and(
          eq(organizationRepository.id, id),
          eq(organizationRepository.organizationId, organizationId),
        ),
      )
      .for('update'),
  );
  const [row] = await database
    .with(old)
    .update(organizationRepository)
    .set({ mode, updatedAt: new Date() })
    .from(old)
    .where(eq(organizationRepository.id, old.id))
    .returning({ ...getTableColumns(organizationRepository), previousMode: old.previousMode });
  if (!row) return null;
  const { previousMode, ...repository } = row;
  return {
    // A hand-edited value reads as the mode that cannot write, as `toRepository` reads it.
    previousMode: isMode(previousMode) ? previousMode : 'observe',
    repository: toRepository(repository),
  };
}

function toInstallation(row: typeof forgeInstallation.$inferSelect): InstallationRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    provider: row.provider,
    externalId: row.externalId,
    accountLogin: row.accountLogin,
    accountType: row.accountType,
    suspended: row.suspendedAt !== null,
  };
}

function toRepository(
  row: typeof organizationRepository.$inferSelect,
): OrganizationRepositoryRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    installationId: row.installationId,
    provider: row.provider,
    externalId: row.externalId,
    owner: row.owner,
    name: row.name,
    // A hand-edited value reads as the mode that cannot write, as `repositories.ts` does.
    mode: isMode(row.mode) ? row.mode : 'observe',
  };
}

/** Postgres reports a unique violation as SQLSTATE 23505, on the error or on its `cause`. */
function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; typeof current === 'object' && current !== null;) {
    if ('code' in current && current.code === '23505') return true;
    current = 'cause' in current ? current.cause : undefined;
  }
  return false;
}
