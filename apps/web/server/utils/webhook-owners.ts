import type { DeliveryLookup, WebhookOptions } from '@code-zero/api';
import type { Edition } from '@code-zero/config';
import { findDeliveryRepository, type DeliveryRepositoryLookup } from '@code-zero/database';
import { githubDeliveryScope } from '@code-zero/source-control';

import { database } from './database.js';
import { settingsAuthority } from './settings.js';

type WebhookOwners = NonNullable<WebhookOptions['owners']>;

/** What the owner lookup reads, injected so a test can hold it in memory. */
export interface WebhookOwnersDependencies {
  readonly edition: Edition;
  /** The store's answer for the Installation and repository a delivery names. */
  readonly find: (input: {
    provider: string;
    installationExternalId: string;
    repositoryExternalId: string;
  }) => Promise<DeliveryRepositoryLookup>;
  /** The limits document an Organization stored. Absent where Organizations keep no limits. */
  readonly limits?: (organizationId: string) => Promise<unknown>;
}

/**
 * Who owns each GitHub delivery, as `ingestWebhook` asks it.
 *
 * A self-hosted deployment never asks the store: its deliveries are the deployment's own work, and
 * it may run with no database at all. `ingestWebhook` does not call the lookup there either; the
 * lookup refuses to as well, so the guarantee does not rest on one caller.
 */
export function createWebhookOwners(dependencies: WebhookOwnersDependencies): WebhookOwners {
  const { edition, find, limits } = dependencies;
  return {
    edition,
    scope: githubDeliveryScope,
    lookup: async (scope): Promise<DeliveryLookup> => {
      if (edition !== 'cloud') return { _tag: 'Unattached' };
      const found = await find({
        provider: scope.provider,
        installationExternalId: scope.installationId,
        repositoryExternalId: scope.repositoryId,
      });
      if (found._tag !== 'Chosen') return found;
      return {
        _tag: 'Chosen',
        organizationId: found.organizationId,
        mode: found.repository.mode,
        limits: (await limits?.(found.organizationId)) ?? null,
      };
    },
  };
}

/** The owner lookup the webhook route hands `ingestWebhook`, over this deployment's stores. */
export async function webhookOwners(): Promise<WebhookOwners> {
  const authority = await settingsAuthority();
  const { organizations } = authority;
  return createWebhookOwners({
    edition: authority.edition,
    find: (input) => findDeliveryRepository(database(), input),
    ...(organizations ? { limits: (id: string) => organizations.read(id) } : {}),
  });
}
