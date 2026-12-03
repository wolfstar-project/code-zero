import type { DeliveryRepositoryLookup } from '@code-zero/database';
import type { DeliveryScope } from '@code-zero/source-control';
import { describe, expect, it, vi } from 'vitest';

import {
  createWebhookOwners,
  type WebhookOwnersDependencies,
} from '../../server/utils/webhook-owners.js';

const SCOPE: DeliveryScope = { provider: 'github', installationId: '42', repositoryId: '7' };

const CHOSEN: DeliveryRepositoryLookup = {
  _tag: 'Chosen',
  organizationId: 'org_a',
  repository: {
    id: 'repo_1',
    organizationId: 'org_a',
    installationId: 'inst_1',
    provider: 'github',
    externalId: '7',
    owner: 'acme',
    name: 'app',
    mode: 'suggest',
  },
};

/** A store lookup that answers `answer` and records what it was asked. */
function finder(answer: DeliveryRepositoryLookup) {
  return vi.fn<WebhookOwnersDependencies['find']>(() => Promise.resolve(answer));
}

describe('createWebhookOwners', () => {
  it('reads the scope from a GitHub payload', () => {
    const owners = createWebhookOwners({ edition: 'cloud', find: finder(CHOSEN) });

    expect(owners.scope({ installation: { id: 42 }, repository: { id: 7 } })).toEqual(SCOPE);
  });

  it('asks the store by the provider ids the delivery names', async () => {
    const find = finder({ _tag: 'Unattached' });
    const owners = createWebhookOwners({ edition: 'cloud', find });

    await expect(owners.lookup(SCOPE)).resolves.toEqual({ _tag: 'Unattached' });
    expect(find).toHaveBeenCalledWith({
      provider: 'github',
      installationExternalId: '42',
      repositoryExternalId: '7',
    });
  });

  it('answers a chosen repository with its Mode and the limits its Organization stored', async () => {
    const limits = { allowed_modes: ['observe'] };
    const read = vi.fn<(organizationId: string) => Promise<unknown>>(() => Promise.resolve(limits));
    const owners = createWebhookOwners({ edition: 'cloud', find: finder(CHOSEN), limits: read });

    await expect(owners.lookup(SCOPE)).resolves.toEqual({
      _tag: 'Chosen',
      organizationId: 'org_a',
      mode: 'suggest',
      limits,
    });
    expect(read).toHaveBeenCalledWith('org_a');
  });

  it('answers null limits when the deployment keeps no Organization limits', async () => {
    const owners = createWebhookOwners({ edition: 'cloud', find: finder(CHOSEN) });

    await expect(owners.lookup(SCOPE)).resolves.toMatchObject({ _tag: 'Chosen', limits: null });
  });

  it('passes a refusal from the store through unchanged', async () => {
    const owners = createWebhookOwners({
      edition: 'cloud',
      find: finder({ _tag: 'Suspended', organizationId: 'org_a' }),
    });

    await expect(owners.lookup(SCOPE)).resolves.toEqual({
      _tag: 'Suspended',
      organizationId: 'org_a',
    });
  });

  it('never asks the store on a self-hosted deployment, which may have no database', async () => {
    const find = finder(CHOSEN);
    const owners = createWebhookOwners({ edition: 'self-hosted', find });

    await expect(owners.lookup(SCOPE)).resolves.toEqual({ _tag: 'Unattached' });
    expect(find).not.toHaveBeenCalled();
  });
});
