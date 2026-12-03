import type { DeliveryScope } from '@code-zero/source-control';
import { describe, expect, it } from 'vitest';

import { webhookOwner, type DeliveryLookup } from './webhook-owner.js';

const SCOPE: DeliveryScope = { provider: 'github', installationId: '42', repositoryId: '7' };

const CHOSEN: DeliveryLookup = {
  _tag: 'Chosen',
  organizationId: 'org_a',
  mode: 'suggest',
  limits: null,
};

describe('webhookOwner', () => {
  it('keeps self-hosted deliveries with no attached Installation as deployment work', () => {
    expect(webhookOwner('self-hosted', null, null)).toEqual({ _tag: 'Deployment' });
    expect(webhookOwner('self-hosted', SCOPE, { _tag: 'Unattached' })).toEqual({
      _tag: 'Deployment',
    });
  });

  it('keeps every self-hosted delivery as deployment work, whatever the lookup says', () => {
    expect(webhookOwner('self-hosted', SCOPE, CHOSEN)).toEqual({ _tag: 'Deployment' });
    expect(
      webhookOwner('self-hosted', SCOPE, { _tag: 'NotChosen', organizationId: 'org_a' }),
    ).toEqual({ _tag: 'Deployment' });
  });

  it('refuses an unattached Installation on the managed cloud', () => {
    expect(webhookOwner('cloud', SCOPE, { _tag: 'Unattached' })).toMatchObject({
      _tag: 'Refused',
    });
    expect(webhookOwner('cloud', null, null)).toMatchObject({ _tag: 'Refused' });
  });

  it('refuses a repository the Organization did not choose', () => {
    expect(
      webhookOwner('cloud', SCOPE, { _tag: 'NotChosen', organizationId: 'org_a' }),
    ).toMatchObject({ _tag: 'Refused' });
  });

  it('refuses a suspended Installation', () => {
    expect(
      webhookOwner('cloud', SCOPE, { _tag: 'Suspended', organizationId: 'org_a' }),
    ).toMatchObject({ _tag: 'Refused' });
  });

  it('assigns a chosen repository to its Organization', () => {
    expect(webhookOwner('cloud', SCOPE, CHOSEN)).toEqual({
      _tag: 'Organization',
      organizationId: 'org_a',
      mode: 'suggest',
      limits: { maxConcurrentTasks: null, commandTimeoutMinutes: null, allowedModes: null },
    });
  });

  it('holds a chosen repository to the limits its Organization stored', () => {
    const owner = webhookOwner('cloud', SCOPE, {
      ...CHOSEN,
      limits: { max_concurrent_tasks: 2, allowed_modes: ['observe'] },
    });
    expect(owner).toMatchObject({
      _tag: 'Organization',
      limits: { maxConcurrentTasks: 2, commandTimeoutMinutes: null, allowedModes: ['observe'] },
    });
  });

  it('refuses an Organization whose stored limits do not parse', () => {
    expect(
      webhookOwner('cloud', SCOPE, { ...CHOSEN, limits: { max_concurrent_tasks: 'many' } }),
    ).toMatchObject({ _tag: 'Refused' });
  });
});
