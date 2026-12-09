import { createHmac } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import type { AuditEvent, DeliveryLookup, TaskStore, WebhookOptions } from '@code-zero/api';
import { defaultDeploymentSettings } from '@code-zero/config';
import { createEvent, setResponseStatus } from 'h3';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SECRET = 'webhook-secret-value';
const AUDIT_ID = /^audit_[0-9a-f-]{36}$/u;

/**
 * The route's Nitro auto-imports, stubbed before the route module loads.
 *
 * `ingestWebhook` is the real one: the route is tested with the owner decision it composes, so a
 * delivery is refused for the same reason it would be in production. Only the deployment's stores,
 * its settings and its owner lookup are doubles, and the audit store records what it is given.
 */
const nitro = vi.hoisted(() => {
  const state: {
    lookup: DeliveryLookup;
    request: Request | null;
    serviceOn: boolean;
    /** The stored Installation, or null when nobody attached it. */
    installation: { suspended: boolean } | null;
    auditFails: boolean;
  } = {
    lookup: { _tag: 'Unattached' },
    request: null,
    serviceOn: false,
    installation: { suspended: false },
    auditFails: false,
  };
  const installationCalls: unknown[][] = [];
  const audit: AuditEvent[] = [];
  const saved: unknown[] = [];
  const taskStore: Pick<TaskStore, 'get' | 'list' | 'save'> = {
    get: () => Promise.resolve(undefined),
    list: () => Promise.resolve([]),
    save: (task) => {
      saved.push(task);
      return Promise.resolve();
    },
  };
  const owners: NonNullable<WebhookOptions['owners']> = {
    edition: 'cloud',
    scope: () => ({ provider: 'github', installationId: '42', repositoryId: '7' }),
    lookup: () => Promise.resolve(state.lookup),
  };
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('githubWebhookSecretFromEnvironment', () => SECRET);
  vi.stubGlobal('checkoutPathFromEnvironment', () => '/srv/checkout');
  vi.stubGlobal('toWebRequest', () => state.request);
  vi.stubGlobal('taskStore', taskStore);
  vi.stubGlobal('deliveryClaimStore', {
    claim: () => Promise.resolve({ claimed: true, outcome: null }),
    complete: () => Promise.resolve(),
    release: () => Promise.resolve(),
  });
  vi.stubGlobal('auditLogStore', {
    append: (record: AuditEvent) => {
      installationCalls.push(['audit', record.action]);
      if (state.auditFails) return Promise.reject(new Error('audit store down'));
      audit.push(record);
      return Promise.resolve();
    },
  });
  vi.stubGlobal('installationService', () => (state.serviceOn ? {} : undefined));
  vi.stubGlobal('database', () => 'database-handle');
  vi.stubGlobal('webhookOwners', () => Promise.resolve(owners));
  // Atomic for one process: the first claim of a key within the hour wins.
  const refusalClaims = new Map<string, string>();
  vi.stubGlobal('webhookRefusalClaims', {
    claim: (key: string) => {
      if (refusalClaims.has(key)) return Promise.resolve({ _tag: 'Held' });
      const token = `token_${String(refusalClaims.size)}`;
      refusalClaims.set(key, token);
      return Promise.resolve({ _tag: 'Claimed', token });
    },
    release: (key: string, token: string) => {
      if (refusalClaims.get(key) === token) refusalClaims.delete(key);
      return Promise.resolve();
    },
  });
  vi.stubGlobal('errors', {
    misconfigured: (name: string) => new Error(`misconfigured ${name}`),
    unavailable: (reason: string) => new Error(reason),
    internal: (error: unknown) => error,
  });
  return { state, audit, saved, refusalClaims, installationCalls };
});

vi.mock('@code-zero/database', () => ({
  findInstallationByExternalId: (...args: unknown[]) => {
    nitro.installationCalls.push(['find', ...args]);
    return Promise.resolve(nitro.state.installation);
  },
  setInstallationSuspended: (...args: unknown[]) => {
    nitro.installationCalls.push(['suspend', ...args]);
    return Promise.resolve(true);
  },
  removeInstallation: (...args: unknown[]) => {
    nitro.installationCalls.push(['remove', ...args]);
    return Promise.resolve(true);
  },
}));

import webhook from '../../server/routes/webhooks/github.post.js';

// Read when a delivery arrives, not when the module loads, so these need no hoisting.
vi.stubGlobal('setResponseStatus', setResponseStatus);
vi.stubGlobal('deploymentRunPolicy', () =>
  Promise.resolve({
    ok: true,
    value: { settings: defaultDeploymentSettings, isolationRequired: true },
  }),
);

/** A signed `pull_request_review` delivery asking for changes on acme/app#7. */
function reviewDelivery(): Request {
  const body = JSON.stringify({
    action: 'submitted',
    installation: { id: 42 },
    repository: { id: 7, name: 'app', owner: { login: 'acme' } },
    pull_request: { number: 7, base: { sha: 'b'.repeat(40) }, head: { sha: 'a'.repeat(40) } },
    review: {
      id: 1,
      body: 'load() can return null',
      state: 'changes_requested',
      user: { login: 'alice', type: 'User' },
    },
  });
  return new Request('https://app.code-zero.dev/webhooks/github', {
    method: 'POST',
    body,
    headers: {
      'x-github-event': 'pull_request_review',
      'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`,
    },
  });
}

/** A delivery of the given event and payload, signed with `signedWith`. */
function signedDelivery(event: string, payload: unknown, signedWith = SECRET): Request {
  const body = JSON.stringify(payload);
  return new Request('https://app.code-zero.dev/webhooks/github', {
    method: 'POST',
    body,
    headers: {
      'x-github-event': event,
      'x-hub-signature-256': `sha256=${createHmac('sha256', signedWith).update(body).digest('hex')}`,
    },
  });
}

function h3Event() {
  const incoming = new IncomingMessage(new Socket());
  return createEvent(incoming, new ServerResponse(incoming));
}

describe('POST /webhooks/github', () => {
  beforeEach(() => {
    nitro.audit.length = 0;
    nitro.saved.length = 0;
    nitro.refusalClaims.clear();
    nitro.installationCalls.length = 0;
    nitro.state.serviceOn = false;
    nitro.state.installation = { suspended: false };
    nitro.state.auditFails = false;
  });

  describe('installation events', () => {
    beforeEach(() => {
      nitro.state.serviceOn = true;
    });

    const FIND = ['find', 'database-handle', 'github', '42'];

    it.each([
      [
        'suspend',
        'installation.suspended',
        false,
        ['suspend', 'database-handle', 'github', '42', true],
      ],
      [
        'unsuspend',
        'installation.unsuspended',
        true,
        ['suspend', 'database-handle', 'github', '42', false],
      ],
      ['deleted', 'installation.deleted', false, ['remove', 'database-handle', 'github', '42']],
    ])('audits %s, then applies it', async (action, audited, suspended, call) => {
      nitro.state.installation = { suspended };
      nitro.state.request = signedDelivery('installation', { action, installation: { id: 42 } });
      const answer = await webhook(h3Event());

      expect(answer).toEqual({ status: 'accepted' });
      expect(nitro.installationCalls).toEqual([FIND, ['audit', audited], call]);
      expect(nitro.audit).toHaveLength(1);
      expect(nitro.audit[0]).toMatchObject({
        id: expect.stringMatching(AUDIT_ID),
        actor: { type: 'system', id: 'github-webhook' },
        action: audited,
        outcome: 'success',
        target: { type: 'installation', id: '42' },
      });
    });

    it('keeps the delete when the audit store fails, so a redelivery can record it', async () => {
      nitro.state.auditFails = true;
      nitro.state.request = signedDelivery('installation', {
        action: 'deleted',
        installation: { id: 42 },
      });

      await expect(webhook(h3Event())).rejects.toThrow('audit store down');
      expect(nitro.installationCalls.map(([name]) => name)).toEqual(['find', 'audit']);
    });

    it.each([
      ['suspended', true],
      ['unsuspended', false],
    ])('records nothing for a repeat of the %s report', async (action, suspended) => {
      nitro.state.installation = { suspended };
      nitro.state.request = signedDelivery('installation', {
        action: action === 'suspended' ? 'suspend' : 'unsuspend',
        installation: { id: 42 },
      });

      await expect(webhook(h3Event())).resolves.toEqual({ status: 'accepted' });
      expect(nitro.installationCalls).toEqual([FIND]);
      expect(nitro.audit).toEqual([]);
    });

    it('accepts an unknown Installation and records nothing', async () => {
      nitro.state.installation = null;
      nitro.state.request = signedDelivery('installation', {
        action: 'deleted',
        installation: { id: 99 },
      });
      const event = h3Event();

      await expect(webhook(event)).resolves.toEqual({ status: 'accepted' });
      expect(event.node.res.statusCode).toBe(200);
      expect(nitro.installationCalls.map(([name]) => name)).toEqual(['find']);
      expect(nitro.audit).toEqual([]);
    });

    it('rejects a bad signature with 400 and changes nothing', async () => {
      nitro.state.request = signedDelivery(
        'installation',
        { action: 'deleted', installation: { id: 42 } },
        'wrong-secret',
      );
      const event = h3Event();

      await expect(webhook(event)).resolves.toEqual({ status: 'rejected' });
      expect(event.node.res.statusCode).toBe(400);
      expect(nitro.installationCalls).toEqual([]);
      expect(nitro.audit).toEqual([]);
    });

    it('ignores a created Installation', async () => {
      nitro.state.request = signedDelivery('installation', {
        action: 'created',
        installation: { id: 42 },
      });

      await expect(webhook(h3Event())).resolves.toMatchObject({ status: 'ignored' });
      expect(nitro.installationCalls).toEqual([]);
      expect(nitro.audit).toEqual([]);
    });

    it('leaves an installation event to the old path when the service is off', async () => {
      nitro.state.serviceOn = false;
      nitro.state.request = signedDelivery('installation', {
        action: 'deleted',
        installation: { id: 42 },
      });

      await expect(webhook(h3Event())).resolves.toMatchObject({ status: 'ignored' });
      expect(nitro.installationCalls).toEqual([]);
    });
  });

  it.each<[string, DeliveryLookup, string]>([
    [
      'a repository the Organization removed',
      { _tag: 'NotChosen', organizationId: 'org_a' },
      'The Organization did not choose this repository',
    ],
    [
      'a suspended Installation',
      { _tag: 'Suspended', organizationId: 'org_a' },
      'The Installation that sent this delivery is suspended',
    ],
  ])('refuses a delivery through %s and audits it once', async (_case, lookup, reason) => {
    nitro.state.lookup = lookup;
    nitro.state.request = reviewDelivery();
    const delivery = h3Event();

    const answer = await webhook(delivery);

    expect(answer).toEqual({ status: 'refused', reason });
    expect(delivery.node.res.statusCode).toBe(200);
    expect(nitro.saved).toEqual([]);
    expect(nitro.audit).toHaveLength(1);
    expect(nitro.audit[0]).toMatchObject({
      id: expect.stringMatching(AUDIT_ID),
      actor: { type: 'system', id: 'github-webhook' },
      action: 'task.create',
      outcome: 'denied',
      reason,
      target: { type: 'repository', id: 'acme/app' },
    });
  });

  it('records one refusal per Installation, repository and reason, and answers every one', async () => {
    nitro.state.lookup = { _tag: 'NotChosen', organizationId: 'org_a' };
    const answers = [];
    for (let delivery = 0; delivery < 3; delivery += 1) {
      nitro.state.request = reviewDelivery();
      const event = h3Event();
      answers.push(await webhook(event));
      expect(event.node.res.statusCode).toBe(200);
    }

    const refused = {
      status: 'refused',
      reason: 'The Organization did not choose this repository',
    };
    expect(answers).toEqual([refused, refused, refused]);
    expect(nitro.audit).toHaveLength(1);

    // Another reason for the same repository is a new record.
    nitro.state.lookup = { _tag: 'Suspended', organizationId: 'org_a' };
    nitro.state.request = reviewDelivery();
    await webhook(h3Event());
    expect(nitro.audit).toHaveLength(2);
  });
});
