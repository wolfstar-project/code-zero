import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  defaultDeploymentSettings,
  type DeploymentSettings,
  type Edition,
} from '@code-zero/config';
import {
  RunnerPool,
  type Runner,
  type SandboxProvider,
  type SandboxRequest,
} from '@code-zero/runner';
import { renderEvidenceMarkdown, type EvidenceBundle } from '@code-zero/shared';
import type { DeliveryScope } from '@code-zero/source-control';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { webhookRefusalEvent } from './audit.js';
import {
  APPROVAL_CLAIM_TIMEOUT_MS,
  MemoryTaskStore,
  PersistentDeliveryClaimStore,
  PersistentTaskStore,
  type DeliveryClaimStore,
  type KeyValueStorage,
  type StoredTask,
  type TaskApproval,
  type TaskStore,
} from './control-plane.js';
import {
  createTask,
  decideApproval,
  health,
  ingestWebhook,
  openIssuePullRequest,
  publishEvidence,
  publishIssueValidation,
  reviewDeliveryKey,
  runTask,
  statusTokenFromEnvironment,
  taskInput,
  tasks,
  type WebhookOptions,
  type WebhookOutcome,
} from './operations.js';
import type { DeliveryLookup } from './webhook-owner.js';

const secret = 'webhook-secret-value';
const MODE_ERROR = /mode/i;
const ISOLATION_ERROR = /isolated sandbox/;
const MODE_REFUSED_ERROR = /not allowed by the deployment settings/;
/** The report of a legacy Task: its change risk, then its one Finding. */
const LEGACY_REPORT =
  /\| Change risk \| `behavioral` \|[\s\S]*Guard the null return in the loader/u;

/** The rendered evidence report of a stored Task, read from the default store's records. */
function storedEvidence(id: string): string | undefined {
  const evidence = tasks.get(id)?.evidence;
  return evidence ? renderEvidenceMarkdown(evidence) : undefined;
}

function sign(body: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** A GitHub delivery for the router: raw body plus the headers GitHub would send. */
function githubDelivery(event: string, body: string, signature = sign(body)) {
  return {
    body,
    headers: { 'x-github-event': event, 'x-hub-signature-256': signature },
  };
}

function reviewPayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    action: 'submitted',
    repository: { name: 'app', owner: { login: 'acme' } },
    pull_request: {
      number: 7,
      base: { sha: 'b'.repeat(40) },
      head: { sha: 'a'.repeat(40) },
    },
    review: {
      id: 1,
      body: 'load() can return null',
      state: 'changes_requested',
      user: { login: 'alice', type: 'User' },
      ...overrides,
    },
  });
}

let checkout: string;

const git = promisify(execFile);

/** Give the checkout the trusted git identity that binds it to a publication target. */
async function bindCheckout(url = 'https://github.com/acme/app.git'): Promise<void> {
  await git('git', ['init', '--quiet'], { cwd: checkout });
  await git('git', ['remote', 'add', 'origin', url], { cwd: checkout });
}

/** A minimal hosted sandbox provider: leases a Runner that never actually gets used in this test. */
function sandboxProvider(): SandboxProvider {
  const runner: Runner = {
    describe: () => ({ kind: 'container', isolated: true, writable: false, network: 'none' }),
    context: async () => '',
    reviewFiles: async () => [],
    read: async () => '',
    readBytes: async () => new Uint8Array(),
    resolveBase: async () => ({ _tag: 'Unavailable', reason: 'no checkout in this suite' }),
    readBase: async () => ({ _tag: 'Absent' }),
    exists: async () => false,
    write: async () => undefined,
    check: async (command) => ({
      kind: null,
      command,
      exitCode: 0,
      stdout: '',
      stderr: '',
      durationMs: 0,
    }),
    changedFiles: async () => [],
  };
  return {
    kind: 'vitehub',
    provision: async (request) => ({ externalId: `remote-${request.taskId}`, runner }),
    stop: async () => undefined,
  };
}

/** A store that forwards every call to `store`, except the ones `overrides` replaces. */
function delegate(store: TaskStore, overrides: Partial<TaskStore>): TaskStore {
  return {
    get: (id) => store.get(id),
    list: () => store.list(),
    save: (task) => store.save(task),
    claimApproval: (...args: Parameters<TaskStore['claimApproval']>) =>
      store.claimApproval(...args),
    settleApproval: (...args: Parameters<TaskStore['settleApproval']>) =>
      store.settleApproval(...args),
    ...overrides,
  };
}

/** An approving decision by `actor`, as a claim records it. */
function approvalBy(actor: string, at: Date): TaskApproval {
  return { decision: 'approved', actor, comment: null, decidedAt: at.toISOString() };
}

function awaitingReview(id: string): StoredTask {
  const timestamp = new Date(0).toISOString();
  return {
    id,
    repository: 'acme/app',
    status: 'needs-human',
    createdAt: timestamp,
    updatedAt: timestamp,
    events: [],
  };
}

/**
 * A linearizable in-memory storage whose first `contenders` conditional writes wait for each other,
 * so they reach the store together. `conditionalWrite: false` leaves `setItemIfAbsent` out.
 */
function barrierStorage(
  contenders: number,
  options: { conditionalWrite?: boolean } = {},
): KeyValueStorage {
  const values = new Map<string, unknown>();
  const waiting: (() => void)[] = [];
  const storage: KeyValueStorage = {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => void values.set(key, value),
    getKeys: async (base = '') => [...values.keys()].filter((key) => key.startsWith(base)),
    removeItem: async (key) => void values.delete(key),
  };
  if (options.conditionalWrite === false) return storage;
  return {
    ...storage,
    async setItemIfAbsent(key, value) {
      if (waiting.length < contenders)
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length >= contenders) for (const release of waiting) release();
        });
      if (values.has(key)) return false;
      values.set(key, value);
      return true;
    },
  };
}

beforeEach(async () => {
  tasks.clear();
  checkout = await mkdtemp(join(tmpdir(), 'code-zero-server-'));
  await writeFile(join(checkout, 'package.json'), JSON.stringify({ scripts: {} }), 'utf8');
});

describe('server task API', () => {
  it('exposes health metadata for Nitro handlers', () => {
    expect(health()).toMatchObject({ status: 'ok', service: 'code-zero' });
  });

  it('keeps task input validation independent from HTTP transport', () => {
    expect(
      taskInput.parse({ repository: '.', feedback: 'Check error handling', mode: 'observe' }),
    ).toMatchObject({ repository: '.', mode: 'observe' });
  });

  it('rejects an unknown mode at the transport edge', () => {
    expect(() => taskInput.parse({ repository: '.', feedback: 'x', mode: 'yolo' })).toThrow(
      MODE_ERROR,
    );
  });

  it('records a human approval only for a task awaiting review', async () => {
    const timestamp = new Date(0).toISOString();
    tasks.set('cz_approval', {
      id: 'cz_approval',
      repository: 'acme/app',
      status: 'needs-human',
      createdAt: timestamp,
      updatedAt: timestamp,
      events: [],
    });

    await expect(
      decideApproval('cz_approval', 'approved', 'release-manager', 'Reviewed evidence'),
    ).resolves.toMatchObject({
      _tag: 'Recorded',
      task: {
        status: 'needs-human',
        approval: {
          decision: 'approved',
          actor: 'release-manager',
          comment: 'Reviewed evidence',
        },
      },
    });
    expect(tasks.get('cz_approval')).toMatchObject({
      approval: { decision: 'approved' },
    });
  });

  it('answers each refused decision as a value and keeps the first Approval', async () => {
    const store = new MemoryTaskStore();
    await store.save(awaitingReview('cz_1'));
    await store.save({ ...awaitingReview('cz_2'), status: 'completed' });

    await expect(
      decideApproval('cz_1', 'approved', 'ada', undefined, store),
    ).resolves.toMatchObject({ _tag: 'Recorded' });
    await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, store)).resolves.toEqual({
      _tag: 'AlreadyDecided',
    });
    await expect(decideApproval('cz_2', 'approved', 'ada', undefined, store)).resolves.toEqual({
      _tag: 'NotAwaitingReview',
    });
    await expect(decideApproval('cz_9', 'approved', 'ada', undefined, store)).resolves.toEqual({
      _tag: 'UnknownTask',
    });
    await expect(store.get('cz_1')).resolves.toMatchObject({
      approval: { decision: 'approved', actor: 'ada' },
    });
  });

  it('keeps a recorded decision whose Task record could not be written', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const T0 = Date.parse('2026-12-03T10:00:00.000Z');
      vi.setSystemTime(T0);
      const store = new MemoryTaskStore();
      await store.save(awaitingReview('cz_1'));
      const failing = delegate(store, {
        save: () => Promise.reject(new Error('storage unavailable')),
      });

      await expect(decideApproval('cz_1', 'approved', 'ada', undefined, failing)).rejects.toThrow(
        'storage unavailable',
      );
      // The claim records the decision, so it is final while its write is retried.
      await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, store)).resolves.toEqual({
        _tag: 'AlreadyDecided',
      });
      vi.setSystemTime(T0 + APPROVAL_CLAIM_TIMEOUT_MS + 1);
      await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, store)).resolves.toEqual({
        _tag: 'AlreadyDecided',
      });
      await expect(store.get('cz_1')).resolves.toMatchObject({
        approval: { decision: 'approved', actor: 'ada' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the first decision when its claim could not be settled', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const T0 = Date.parse('2026-12-03T10:00:00.000Z');
      vi.setSystemTime(T0);
      const store = new MemoryTaskStore();
      await store.save(awaitingReview('cz_1'));
      const before = await store.get('cz_1');
      const unsettled = delegate(store, {
        settleApproval: () => Promise.reject(new Error('database unavailable')),
      });
      await expect(decideApproval('cz_1', 'approved', 'ada', undefined, unsettled)).rejects.toThrow(
        'could not be settled',
      );

      // An eventually consistent KV still serves the Task from before the Approval.
      const lagging = delegate(store, { get: async () => structuredClone(before) });
      vi.setSystemTime(T0 + APPROVAL_CLAIM_TIMEOUT_MS + 1);
      await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, lagging)).resolves.toEqual({
        _tag: 'AlreadyDecided',
      });
      await expect(store.get('cz_1')).resolves.toMatchObject({
        approval: { decision: 'approved', actor: 'ada' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('records exactly one Approval when two decisions reach the claim together', async () => {
    // Both callers read the Task without an Approval and claim at the same moment: the interleaving
    // that once left both claims lost and the Task undecidable.
    const store = new PersistentTaskStore(barrierStorage(2), []);
    await store.save(awaitingReview('cz_1'));

    const outcomes = await Promise.all([
      decideApproval('cz_1', 'approved', 'ada', undefined, store),
      decideApproval('cz_1', 'rejected', 'bob', undefined, store),
    ]);

    const recorded = outcomes.filter((outcome) => outcome._tag === 'Recorded');
    expect(recorded).toHaveLength(1);
    expect(['AlreadyDecided', 'Contended']).toContain(
      outcomes.find((outcome) => outcome._tag !== 'Recorded')?._tag,
    );
    await expect(store.get('cz_1')).resolves.toMatchObject({
      approval: recorded[0]?._tag === 'Recorded' ? recorded[0].task.approval : {},
    });
    await expect(decideApproval('cz_1', 'approved', 'cy', undefined, store)).resolves.toEqual({
      _tag: 'AlreadyDecided',
    });
  });

  it('answers AlreadyDecided while another decision is being written', async () => {
    const store = new MemoryTaskStore();
    await store.save(awaitingReview('cz_1'));
    await store.claimApproval('cz_1', approvalBy('ada', new Date()), new Date());

    await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, store)).resolves.toEqual({
      _tag: 'AlreadyDecided',
    });
    await expect(store.get('cz_1')).resolves.not.toHaveProperty('approval');
  });

  it('writes the decision of a holder that died before writing it', async () => {
    const store = new MemoryTaskStore();
    await store.save(awaitingReview('cz_1'));
    // Claimed long ago and never settled: its holder died between the claim and the write.
    await store.claimApproval('cz_1', approvalBy('ada', new Date(0)), new Date(0));

    await expect(decideApproval('cz_1', 'rejected', 'bob', undefined, store)).resolves.toEqual({
      _tag: 'AlreadyDecided',
    });
    await expect(store.get('cz_1')).resolves.toMatchObject({
      approval: { decision: 'approved', actor: 'ada' },
    });
  });

  it('refuses a decision where the store cannot claim an Approval atomically', async () => {
    const store = new PersistentTaskStore(barrierStorage(0, { conditionalWrite: false }), []);
    await store.save(awaitingReview('cz_1'));

    await expect(decideApproval('cz_1', 'approved', 'ada', undefined, store)).resolves.toEqual({
      _tag: 'ClaimUnavailable',
    });
    await expect(store.get('cz_1')).resolves.not.toHaveProperty('approval');
  });
});

describe('runTask', () => {
  it('stores the result and its evidence together', async () => {
    const result = await runTask({
      repository: checkout,
      feedback: 'load() is wrong',
      mode: 'observe',
    });
    expect(tasks.get(result.id)?.result).toEqual(result);
    expect(storedEvidence(result.id)).toContain('## Code Zero');
    expect(tasks.size).toBe(1);
  });

  it('produces a read-only boundary for an observe run', async () => {
    const result = await runTask({
      repository: checkout,
      feedback: 'load() is wrong',
      mode: 'observe',
    });
    expect(result.runner.writable).toBe(false);
    expect(result.changedFiles).toEqual([]);
  });

  it('keeps the boundary read-only in fix mode while policy disables autofix', async () => {
    const result = await runTask({
      repository: checkout,
      feedback: 'load() is wrong',
      mode: 'fix',
    });
    expect(result.runner.writable).toBe(false);
  });

  it('reports an unverified conclusion when no model is configured', async () => {
    const result = await runTask({
      repository: checkout,
      feedback: 'load() is wrong',
      mode: 'observe',
    });
    expect(result.verified).toBe(false);
    expect(result.verdict).toBe('rejected');
  });

  it('refuses claude-code under a RunnerPool lease instead of spawning it unisolated on the host', async () => {
    // SandboxProvider (vitehub/cloudflare/vercel/custom) returns only a bounded-command Runner,
    // never a live process handle — there is no way to route the CLI's duplex spawn through the
    // same hosted boundary the lease gives repository commands, so a lease refuses the transport
    // outright rather than silently falling back to a host spawn that bypasses it.
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nmode: observe\nmodel:\n  provider: claude-code\n  name: sonnet\n',
      'utf8',
    );
    const original = process.env.CODE_ZERO_ENABLE_CLAUDE_CODE_PROVIDER;
    process.env.CODE_ZERO_ENABLE_CLAUDE_CODE_PROVIDER = 'true';
    try {
      const pool = new RunnerPool(sandboxProvider(), {
        maxActive: 1,
        maxActivePerRepository: 1,
        // At least defaultConfig.agent.timeoutMs (1_800_000): runTask requests that as leaseMs.
        maxLeaseMs: 2_000_000,
      });
      const result = await runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
        { runnerPool: pool },
      );
      // No CODE_ZERO_MODEL_FALLBACK_PROVIDER is configured in this test, so the refusal has
      // nothing to degrade to and the run fails outright rather than spawning the CLI unisolated
      // on the host. `modelFromEnvironment` proves the companion guarantee — that a configured
      // fallback IS honored here instead of being skipped — at the unit level in
      // packages/core/models/src/index.test.ts ("preserves a configured fallback when a composition
      // root refuses the transport"), since exercising a real fallback provider end to end here
      // would require a live model call.
      expect(result.state).toBe('failed');
      expect(result.findings).toEqual([]);
      expect(result.verified).toBe(false);
    } finally {
      if (original === undefined) delete process.env.CODE_ZERO_ENABLE_CLAUDE_CODE_PROVIDER;
      else process.env.CODE_ZERO_ENABLE_CLAUDE_CODE_PROVIDER = original;
    }
  });
});

describe('runTask under deployment settings', () => {
  const observeOnly: DeploymentSettings = {
    ...defaultDeploymentSettings,
    execution: { ...defaultDeploymentSettings.execution, allowedModes: ['observe'] },
  };

  it('refuses a mode the settings do not allow before recording anything', async () => {
    await expect(
      runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'suggest' },
        { policy: { settings: observeOnly } },
      ),
    ).rejects.toThrow(MODE_REFUSED_ERROR);
    expect(tasks.size).toBe(0);
  });

  it('refuses a mode an organization narrowed away even though the plan allows it', async () => {
    await expect(
      runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'suggest' },
        {
          policy: {
            settings: defaultDeploymentSettings,
            organization: {
              id: 'org-a',
              limits: {
                maxConcurrentTasks: null,
                commandTimeoutMinutes: null,
                allowedModes: ['observe'],
              },
            },
          },
        },
      ),
    ).rejects.toThrow(MODE_REFUSED_ERROR);
  });

  it('runs inside the deployment sandbox with the narrower network, whatever the repository says', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\npermissions:\n  network: full\nrunner:\n  isolation: local\n',
      'utf8',
    );
    const result = await runTask(
      { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
      {
        policy: {
          settings: {
            ...defaultDeploymentSettings,
            execution: { ...defaultDeploymentSettings.execution, maxNetwork: 'none' },
            runner: { isolation: 'container', engine: 'docker', image: 'ghcr.io/acme/runner:1' },
          },
        },
      },
    );

    expect(result.runner).toMatchObject({ kind: 'container', isolated: true, network: 'none' });
  });

  it.each(['none', 'restricted'] as const)(
    'refuses local execution when the deployment requires %s networking',
    async (maxNetwork) => {
      await writeFile(
        join(checkout, '.code-zero.yml'),
        'version: 1\nrunner:\n  isolation: local\n',
      );
      await expect(
        runTask(
          { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
          {
            policy: {
              settings: {
                ...defaultDeploymentSettings,
                execution: { ...defaultDeploymentSettings.execution, maxNetwork },
              },
            },
          },
        ),
      ).rejects.toThrow('cannot enforce the deployment network policy');
      expect([...tasks.values()][0]?.status).toBe('failed');
    },
  );

  it('releases a hosted runner that exceeds the deployment network ceiling before using it', async () => {
    const provider = sandboxProvider();
    const stopped: string[] = [];
    const pool = new RunnerPool(
      {
        ...provider,
        provision: async (request) => {
          const sandbox = await provider.provision(request);
          return {
            ...sandbox,
            runner: {
              ...sandbox.runner,
              describe: () => ({ ...sandbox.runner.describe(), network: 'full' as const }),
              context: async () => {
                throw new Error('Unsafe runner was used');
              },
            },
          };
        },
        stop: async (externalId) => {
          stopped.push(externalId);
        },
      },
      { maxActive: 1, maxActivePerRepository: 1, maxLeaseMs: 3_600_000 },
    );
    await expect(
      runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
        {
          runnerPool: pool,
          policy: {
            settings: {
              ...defaultDeploymentSettings,
              execution: { ...defaultDeploymentSettings.execution, maxNetwork: 'none' },
            },
          },
        },
      ),
    ).rejects.toThrow('cannot enforce the deployment network policy');
    expect(stopped).toHaveLength(1);
  });

  it('sends a hosted sandbox the network ceiling and the command timeout as its lease', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\npermissions:\n  network: full\n',
      'utf8',
    );
    const requests: SandboxRequest[] = [];
    const provider = sandboxProvider();
    const pool = new RunnerPool(
      {
        ...provider,
        provision: (request) => {
          requests.push(request);
          return provider.provision(request);
        },
      },
      { maxActive: 1, maxActivePerRepository: 1, maxLeaseMs: 3_600_000 },
    );

    await runTask(
      { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
      {
        runnerPool: pool,
        policy: {
          settings: {
            ...defaultDeploymentSettings,
            execution: {
              ...defaultDeploymentSettings.execution,
              commandTimeoutMinutes: 5,
              maxNetwork: 'restricted',
            },
          },
        },
      },
    );

    expect(requests).toMatchObject([{ network: 'restricted', leaseMs: 300_000 }]);
  });

  it('refuses a run that must be isolated when the hosted sandbox hands back an unisolated runner', async () => {
    const provider = sandboxProvider();
    const stopped: string[] = [];
    const pool = new RunnerPool(
      {
        ...provider,
        provision: async (request) => {
          const sandbox = await provider.provision(request);
          const unisolated = () => ({ ...sandbox.runner.describe(), isolated: false });
          return { ...sandbox, runner: { ...sandbox.runner, describe: unisolated } };
        },
        stop: (externalId) => {
          stopped.push(externalId);
          return Promise.resolve();
        },
      },
      { maxActive: 1, maxActivePerRepository: 1, maxLeaseMs: 3_600_000 },
    );

    await expect(
      runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
        {
          runnerPool: pool,
          policy: { settings: defaultDeploymentSettings, isolationRequired: true },
        },
      ),
    ).rejects.toThrow(ISOLATION_ERROR);
    expect(stopped).toHaveLength(1);
  });

  it('refuses a run that must be isolated when no sandbox exists, before recording it', async () => {
    await expect(
      runTask(
        { repository: checkout, feedback: 'load() is wrong', mode: 'observe' },
        { policy: { settings: defaultDeploymentSettings, isolationRequired: true } },
      ),
    ).rejects.toThrow(ISOLATION_ERROR);
    expect(tasks.size).toBe(0);
  });
});

describe('ingestWebhook', () => {
  const options = () => ({
    providers: [{ kind: 'github' as const, secret }],
    checkoutPath: checkout,
  });

  it('rejects a delivery no configured provider recognizes', async () => {
    const body = reviewPayload();
    await expect(
      ingestWebhook({ body, headers: { 'x-gitlab-event': 'Note Hook' } }, options()),
    ).resolves.toEqual({
      status: 'rejected',
      reason: 'No configured provider recognizes this delivery',
    });
    expect(tasks.size).toBe(0);
  });

  it('rejects a forged signature before parsing the payload', async () => {
    const body = reviewPayload();
    await expect(
      ingestWebhook(githubDelivery('pull_request_review', body, 'sha256=deadbeef'), options()),
    ).resolves.toEqual({ status: 'rejected', reason: 'Invalid webhook signature' });
    expect(tasks.size).toBe(0);
  });

  it('rejects a body that is not JSON', async () => {
    const outcome = await ingestWebhook(
      githubDelivery('pull_request_review', 'not json'),
      options(),
    );
    expect(outcome).toEqual({ status: 'rejected', reason: 'Webhook body is not valid JSON' });
  });

  it('ignores an event that carries no claim to validate', async () => {
    const outcome = await ingestWebhook(
      githubDelivery('pull_request_review', reviewPayload({ state: 'approved' })),
      options(),
    );
    expect(outcome.status).toBe('ignored');
    expect(tasks.size).toBe(0);
  });

  it('ignores its own account so a run cannot answer itself', async () => {
    const outcome = await ingestWebhook(
      githubDelivery('pull_request_review', reviewPayload({ user: { login: 'code-zero[bot]' } })),
      { ...options(), ignoreAuthors: ['code-zero[bot]'] },
    );
    expect(outcome.status).toBe('ignored');
  });

  it('runs an authenticated review in observe mode and never writes', async () => {
    const outcome = await ingestWebhook(
      githubDelivery('pull_request_review', reviewPayload()),
      options(),
    );
    expect(outcome.status).toBe('accepted');
    if (outcome.status !== 'accepted' || !('changeRequest' in outcome)) return;
    expect(outcome.provider).toBe('github');
    expect(outcome.changeRequest).toEqual({
      provider: 'github',
      owner: 'acme',
      repo: 'app',
      number: 7,
      baseSha: 'b'.repeat(40),
      headSha: 'a'.repeat(40),
    });
    expect(outcome.result.runner.writable).toBe(false);
    expect(outcome.result.changedFiles).toEqual([]);
    expect(outcome.result.summary).toContain('github:acme/app#7');
  });

  it('accepts deliveries from a second configured provider in the same deployment', async () => {
    const body = JSON.stringify({
      object_kind: 'note',
      user: { username: 'alice' },
      project: { path_with_namespace: 'acme/app' },
      object_attributes: {
        id: 11,
        note: 'load() can return null',
        noteable_type: 'MergeRequest',
      },
      merge_request: { iid: 7, last_commit: { id: 'a'.repeat(40) } },
    });
    const outcome = await ingestWebhook(
      { body, headers: { 'x-gitlab-event': 'Note Hook', 'x-gitlab-token': secret } },
      { ...options(), providers: [...options().providers, { kind: 'gitlab' as const, secret }] },
    );
    expect(outcome.status).toBe('accepted');
    if (outcome.status !== 'accepted' || !('changeRequest' in outcome)) return;
    expect(outcome.provider).toBe('gitlab');
    expect(outcome.changeRequest.baseSha).toBeUndefined();
    expect(outcome.result.summary).toContain('gitlab:acme/app!7');
  });

  it('ignores proactive pull-request events until repository policy enables them', async () => {
    const body = JSON.stringify({
      action: 'synchronize',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: {
        number: 7,
        base: { sha: 'b'.repeat(40) },
        head: { sha: 'a'.repeat(40) },
      },
    });
    await expect(ingestWebhook(githubDelivery('pull_request', body), options())).resolves.toEqual({
      status: 'ignored',
      reason: 'Proactive review is disabled by repository policy',
    });
  });

  it('runs an enabled proactive pull-request review in repository mode', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nproactive:\n  enabled: true\nmode: observe\n',
      'utf8',
    );
    const body = JSON.stringify({
      action: 'opened',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: {
        number: 7,
        base: { sha: 'b'.repeat(40) },
        head: { sha: 'a'.repeat(40) },
      },
    });
    const outcome = await ingestWebhook(githubDelivery('pull_request', body), options());
    expect(outcome.status).toBe('accepted');
    if (outcome.status !== 'accepted') return;
    expect(outcome.result.runner.writable).toBe(false);
    expect(storedEvidence(outcome.result.id)).toContain('proactive finding');
  });

  it('ignores a proactive review in a mode the deployment settings do not allow', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nproactive:\n  enabled: true\nmode: suggest\n',
      'utf8',
    );
    const body = JSON.stringify({
      action: 'opened',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: {
        number: 7,
        base: { sha: 'b'.repeat(40) },
        head: { sha: 'a'.repeat(40) },
      },
    });
    const outcome = await ingestWebhook(githubDelivery('pull_request', body), {
      ...options(),
      policy: {
        settings: {
          ...defaultDeploymentSettings,
          execution: { ...defaultDeploymentSettings.execution, allowedModes: ['observe'] },
        },
      },
    });

    expect(outcome).toEqual({
      status: 'ignored',
      reason: 'The deployment settings do not allow suggest runs',
    });
    expect(tasks.size).toBe(0);
  });

  it('replays the recorded outcome for a redelivered proactive review rather than running it twice', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nproactive:\n  enabled: true\nmode: observe\n',
      'utf8',
    );
    const deliveryClaims = new PersistentDeliveryClaimStore(memoryStorage(), []);
    const body = JSON.stringify({
      action: 'opened',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: { number: 7, base: { sha: 'b'.repeat(40) }, head: { sha: 'a'.repeat(40) } },
    });
    const first = await ingestWebhook(githubDelivery('pull_request', body), {
      ...options(),
      deliveryClaims,
    });
    const second = await ingestWebhook(githubDelivery('pull_request', body), {
      ...options(),
      deliveryClaims,
    });

    expect(first.status).toBe('accepted');
    expect(second).toEqual(JSON.parse(JSON.stringify(first)));
    expect(tasks.size).toBe(1);
  });

  it('declines a proactive review already claimed by another channel, such as a poller pass', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nproactive:\n  enabled: true\nmode: observe\n',
      'utf8',
    );
    // The same key `apps/web`'s poller claims for the identical commit — this is what makes
    // the two channels share one outcome instead of each running its own review.
    const claimedKey = reviewDeliveryKey({
      provider: 'github',
      owner: 'acme',
      repo: 'app',
      number: 7,
      headSha: 'a'.repeat(40),
    });
    const deliveryClaims: DeliveryClaimStore = {
      claim: async (key) =>
        key === claimedKey ? { claimed: false, outcome: null } : { claimed: true, outcome: null },
      complete: async () => undefined,
      release: async () => undefined,
    };
    const body = JSON.stringify({
      action: 'opened',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: { number: 7, base: { sha: 'b'.repeat(40) }, head: { sha: 'a'.repeat(40) } },
    });

    const outcome = await ingestWebhook(githubDelivery('pull_request', body), {
      ...options(),
      deliveryClaims,
    });

    expect(outcome).toEqual({
      status: 'ignored',
      reason: 'This commit is already claimed by an in-flight review',
    });
    expect(tasks.size).toBe(0);
  });
});

function issuePayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    action: 'labeled',
    repository: { name: 'app', owner: { login: 'acme' } },
    issue: {
      number: 12,
      state: 'open',
      title: 'Guard the null return in the loader',
      body: 'load() returns null and callers dereference it.',
      user: { login: 'dev', type: 'User' },
      labels: [{ name: 'code-zero' }],
      ...overrides,
    },
  });
}

/** A GitHub `issues` delivery, optionally carrying a delivery identifier for dedup tests. */
function issuesDelivery(body: string, delivery?: string) {
  return {
    body,
    headers: {
      'x-github-event': 'issues',
      'x-hub-signature-256': sign(body),
      ...(delivery ? { 'x-github-delivery': delivery } : {}),
    },
  };
}

describe('ingestWebhook issue tasks', () => {
  const options = () => ({
    providers: [{ kind: 'github' as const, secret }],
    checkoutPath: checkout,
    deliveries: new Map<string, Promise<WebhookOutcome>>(),
  });

  it('ignores issue events until repository policy enables them', async () => {
    const body = issuePayload();
    await expect(ingestWebhook(issuesDelivery(body), options())).resolves.toEqual({
      status: 'ignored',
      reason: 'Issue tasks are disabled by repository policy',
    });
    expect(tasks.size).toBe(0);
  });

  it('ignores an enabled repository issue without the required label', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    const body = issuePayload({ labels: [{ name: 'bug' }] });
    await expect(ingestWebhook(issuesDelivery(body), options())).resolves.toEqual({
      status: 'ignored',
      reason: 'No actionable issue task in this event',
    });
    expect(tasks.size).toBe(0);
  });

  it('runs a labeled issue task in repository mode and withholds the pull request', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const body = issuePayload();
    const outcome = await ingestWebhook(issuesDelivery(body), options());
    expect(outcome.status).toBe('accepted');
    if (outcome.status !== 'accepted' || !('issue' in outcome)) return;
    expect(outcome.issue).toEqual({ owner: 'acme', repo: 'app', number: 12 });
    // No model is configured, so the task is rejected, stays unverified, and must not produce a
    // pull request; the reason is reported instead of a fabricated success.
    expect(outcome.result.verified).toBe(false);
    expect(outcome.openedPullRequest).toBeNull();
    expect(outcome.pullRequestReason).toContain('not accepted');
    // The validation verdict still wants to reach the issue; only the missing token stops it.
    expect(outcome.validationComment).toEqual({
      posted: false,
      reason: 'GITHUB_TOKEN is not configured',
    });
    expect(storedEvidence(outcome.result.id)).toContain('issue task');
  });

  it('keeps the validation comment off when repository policy disables it', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n  validationComment: false\n',
      'utf8',
    );
    await bindCheckout();
    const body = issuePayload();
    const outcome = await ingestWebhook(issuesDelivery(body), {
      ...options(),
      github: { token: 'ghs_token_value' },
    });
    expect(outcome.status).toBe('accepted');
    if (outcome.status !== 'accepted' || !('validationComment' in outcome)) return;
    expect(outcome.validationComment).toEqual({
      posted: false,
      reason: 'Validation comments are disabled by repository policy',
    });
  });

  it('rejects an issue event whose checkout tracks a different repository', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout('https://github.com/donor/library.git');
    const body = issuePayload();
    const outcome = await ingestWebhook(issuesDelivery(body), options());
    expect(outcome).toEqual({
      status: 'rejected',
      reason: expect.stringContaining('checkout tracks donor/library') as unknown,
    });
    expect(tasks.size).toBe(0);
  });

  it('rejects an issue event when the checkout declares no trusted identity', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    const body = issuePayload();
    const outcome = await ingestWebhook(issuesDelivery(body), options());
    expect(outcome).toEqual({
      status: 'rejected',
      reason: expect.stringContaining('trusted origin repository') as unknown,
    });
    expect(tasks.size).toBe(0);
  });

  it('returns the recorded outcome for a redelivered issue event instead of a second run', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const body = issuePayload();
    const shared = options();
    const request = issuesDelivery(body, 'delivery-guid-1');
    const first = await ingestWebhook(request, shared);
    const second = await ingestWebhook(request, shared);
    expect(first.status).toBe('accepted');
    expect(second).toBe(first);
    expect(tasks.size).toBe(1);
  });

  it('deduplicates a redelivery by payload when no delivery identifier is supplied', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const body = issuePayload();
    const shared = options();
    const first = await ingestWebhook(issuesDelivery(body), shared);
    const second = await ingestWebhook(issuesDelivery(body), shared);
    expect(second).toBe(first);
    expect(tasks.size).toBe(1);
  });

  it('replays the durably recorded outcome after a restart discards in-process claims', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const deliveryClaims = new PersistentDeliveryClaimStore(memoryStorage(), []);
    const body = issuePayload();
    const request = issuesDelivery(body, 'delivery-guid-2');
    const first = await ingestWebhook(request, { ...options(), deliveryClaims });
    // A fresh in-process registry simulates a restarted or different server instance.
    const second = await ingestWebhook(request, { ...options(), deliveryClaims });
    expect(first.status).toBe('accepted');
    expect(second).toEqual(JSON.parse(JSON.stringify(first)));
    expect(tasks.size).toBe(1);
  });

  it('declines a redelivery while another instance holds the durable claim', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const deliveryClaims: DeliveryClaimStore = {
      claim: async () => ({ claimed: false, outcome: null }),
      complete: async () => undefined,
      release: async () => undefined,
    };
    const body = issuePayload();
    const outcome = await ingestWebhook(issuesDelivery(body, 'delivery-guid-3'), {
      ...options(),
      deliveryClaims,
    });
    expect(outcome).toEqual({
      status: 'ignored',
      reason: 'This delivery is already claimed by an in-flight run',
    });
    expect(tasks.size).toBe(0);
  });
});

describe('the pull request and the Mode of a Task', () => {
  const options = () => ({
    providers: [{ kind: 'github' as const, secret }],
    checkoutPath: checkout,
    deliveries: new Map<string, Promise<WebhookOutcome>>(),
  });

  it('records the pull request a review Task works on, and its Mode', async () => {
    const body = JSON.stringify({
      action: 'submitted',
      repository: { name: 'app', owner: { login: 'acme' } },
      pull_request: {
        number: 7,
        title: 'Fix load',
        user: { login: 'alice', type: 'User' },
        html_url: 'https://github.com/acme/app/pull/7',
        base: { sha: 'b'.repeat(40) },
        head: { sha: 'a'.repeat(40) },
      },
      review: {
        id: 1,
        body: 'load() can return null',
        state: 'changes_requested',
        user: { login: 'alice', type: 'User' },
      },
    });
    const outcome = await ingestWebhook(githubDelivery('pull_request_review', body), options());
    if (outcome.status !== 'accepted') throw new Error(`Expected a Task, got ${outcome.status}`);
    const task = tasks.get(outcome.result.id);
    expect(task?.mode).toBe('observe');
    expect(task?.subject).toEqual({
      _tag: 'PullRequest',
      provider: 'github',
      owner: 'acme',
      repo: 'app',
      number: 7,
      details: {
        title: 'Fix load',
        author: 'alice',
        url: 'https://github.com/acme/app/pull/7',
      },
    });
  });

  it('records a pull request without details when the delivery carries none', async () => {
    const outcome = await ingestWebhook(
      githubDelivery('pull_request_review', reviewPayload()),
      options(),
    );
    if (outcome.status !== 'accepted') throw new Error(`Expected a Task, got ${outcome.status}`);
    expect(tasks.get(outcome.result.id)?.subject).toMatchObject({
      _tag: 'PullRequest',
      number: 7,
      details: null,
    });
  });

  it('records the issue an issue Task works on', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const outcome = await ingestWebhook(issuesDelivery(issuePayload()), options());
    if (outcome.status !== 'accepted') throw new Error(`Expected a Task, got ${outcome.status}`);
    const task = tasks.get(outcome.result.id);
    expect(task?.mode).toBe('observe');
    expect(task?.subject).toEqual({
      _tag: 'Issue',
      owner: 'acme',
      repo: 'app',
      number: 12,
      title: 'Guard the null return in the loader',
      url: 'https://github.com/acme/app/issues/12',
    });
  });

  it('records the Mode of a Task created through the API, and no pull request', async () => {
    const result = await createTask(
      taskInput.parse({ repository: checkout, feedback: 'load() is wrong', mode: 'suggest' }),
    );
    const task = tasks.get(result.id);
    expect(task?.mode).toBe('suggest');
    expect(task).not.toHaveProperty('subject');
  });

  it('shows the Mode and the pull request from the first write, while the Task is queued', async () => {
    const saved: StoredTask[] = [];
    const store = new MemoryTaskStore();
    const recording = delegate(store, {
      save: async (task) => {
        saved.push(structuredClone(task));
        await store.save(task);
      },
    });
    const subject = {
      _tag: 'PullRequest' as const,
      provider: 'github',
      owner: 'acme',
      repo: 'app',
      number: 7,
      details: null,
    };
    await runTask(
      { repository: checkout, feedback: 'x', mode: 'observe' },
      { store: recording, subject },
    );
    expect(saved[0]).toMatchObject({ status: 'queued', mode: 'observe', subject });
  });
});

const DELIVERY_SCOPE: DeliveryScope = {
  provider: 'github',
  installationId: '42',
  repositoryId: '7',
};

/** Webhook owners that answer every delivery with one lookup, and record each scope asked about. */
function ownersOf(lookup: DeliveryLookup, edition: Edition = 'cloud') {
  const asked: DeliveryScope[] = [];
  const owners: NonNullable<WebhookOptions['owners']> = {
    edition,
    scope: () => DELIVERY_SCOPE,
    lookup: async (scope) => {
      asked.push(scope);
      return lookup;
    },
  };
  return { owners, asked };
}

function chosen(organizationId: string, mode: 'observe' | 'suggest', limits: unknown = null) {
  return ownersOf({ _tag: 'Chosen', organizationId, mode, limits });
}

/** A durable claim store that records every key claimed, so a test can assert none was. */
function recordingClaims() {
  const claimed: string[] = [];
  const claims: DeliveryClaimStore = {
    claim: async (key) => {
      claimed.push(key);
      return { claimed: true, outcome: null };
    },
    complete: async () => undefined,
    release: async () => undefined,
  };
  return { claims, claimed };
}

/** A pull request opened on a repository whose policy enables proactive review in `suggest`. */
async function proactiveDelivery() {
  await writeFile(
    join(checkout, '.code-zero.yml'),
    'version: 1\nproactive:\n  enabled: true\nmode: suggest\n',
    'utf8',
  );
  return githubDelivery(
    'pull_request',
    JSON.stringify({
      action: 'opened',
      installation: { id: 42 },
      repository: { id: 7, name: 'app', owner: { login: 'acme' } },
      pull_request: { number: 7, base: { sha: 'b'.repeat(40) }, head: { sha: 'a'.repeat(40) } },
    }),
  );
}

describe('ingestWebhook owners', () => {
  let store: MemoryTaskStore;
  const options = () => ({
    providers: [{ kind: 'github' as const, secret }],
    checkoutPath: checkout,
    store,
    deliveries: new Map<string, Promise<WebhookOutcome>>(),
  });

  beforeEach(() => {
    store = new MemoryTaskStore();
  });

  it('records the Organization and narrows the Mode to the repository’s', async () => {
    await bindCheckout();
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      owners: chosen('org_a', 'observe').owners,
    });
    const [task] = await store.list();
    expect(outcome.status).toBe('accepted');
    expect(task?.organizationId).toBe('org_a');
    expect(task?.evidence?.mode).toBe('observe');
  });

  it('holds the run to the limits its Organization stored', async () => {
    await bindCheckout();
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      owners: chosen('org_a', 'suggest', { allowed_modes: ['observe'] }).owners,
    });
    expect(outcome).toEqual({
      status: 'ignored',
      reason: 'The deployment settings do not allow suggest runs',
    });
    expect(await store.list()).toEqual([]);
  });

  it('refuses a review of a checkout that holds another repository than the delivery', async () => {
    // The single configured checkout is Organization A's repository; the delivery is for the
    // repository Organization B chose.
    await bindCheckout('https://github.com/org-a/service.git');
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      owners: chosen('org_b', 'observe').owners,
    });
    expect(outcome).toEqual({
      status: 'refused',
      reason: 'The event claims repository acme/app, but the checkout tracks org-a/service.',
      repository: 'acme/app',
      installationId: '42',
    });
    await expect(store.list()).resolves.toEqual([]);
  });

  it('refuses an Organization review where the checkout names no origin repository', async () => {
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      owners: chosen('org_a', 'observe').owners,
    });
    expect(outcome).toMatchObject({
      status: 'refused',
      reason: expect.stringContaining('trusted origin repository') as unknown,
      repository: 'acme/app',
    });
    await expect(store.list()).resolves.toEqual([]);
  });

  it('creates no Task for a repository the Organization removed', async () => {
    const { claims, claimed } = recordingClaims();
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      deliveryClaims: claims,
      owners: ownersOf({ _tag: 'NotChosen', organizationId: 'org_a' }).owners,
    });
    expect(outcome).toMatchObject({ status: 'refused', repository: 'acme/app' });
    expect(await store.list()).toEqual([]);
    expect(claimed).toEqual([]);
  });

  it('creates no Task through a suspended Installation', async () => {
    const outcome = await ingestWebhook(await proactiveDelivery(), {
      ...options(),
      owners: ownersOf({ _tag: 'Suspended', organizationId: 'org_a' }).owners,
    });
    expect(outcome).toMatchObject({ status: 'refused', repository: 'acme/app' });
    expect(await store.list()).toEqual([]);
  });

  it('refuses a review delivery the managed cloud cannot place in an Organization', async () => {
    const outcome = await ingestWebhook(githubDelivery('pull_request_review', reviewPayload()), {
      ...options(),
      owners: ownersOf({ _tag: 'Unattached' }).owners,
    });
    expect(outcome).toMatchObject({ status: 'refused', repository: 'acme/app' });
    expect(await store.list()).toEqual([]);
  });

  it('applies the same owner to an issue delivery', async () => {
    await writeFile(
      join(checkout, '.code-zero.yml'),
      'version: 1\nissues:\n  enabled: true\n',
      'utf8',
    );
    await bindCheckout();
    const accepted = await ingestWebhook(issuesDelivery(issuePayload()), {
      ...options(),
      owners: chosen('org_a', 'observe').owners,
    });
    expect(accepted.status).toBe('accepted');
    expect((await store.list()).map((task) => task.organizationId)).toEqual(['org_a']);

    const { claims, claimed } = recordingClaims();
    const refused = await ingestWebhook(issuesDelivery(issuePayload({ number: 13 })), {
      ...options(),
      deliveryClaims: claims,
      owners: ownersOf({ _tag: 'NotChosen', organizationId: 'org_a' }).owners,
    });
    expect(refused).toMatchObject({ status: 'refused', repository: 'acme/app' });
    expect(await store.list()).toHaveLength(1);
    expect(claimed).toEqual([]);
  });

  it('ignores a delivery that is not actionable, with no owner lookup', async () => {
    const { owners, asked } = ownersOf({ _tag: 'Unattached' });
    const outcome = await ingestWebhook(githubDelivery('ping', JSON.stringify({ zen: 'hi' })), {
      ...options(),
      owners,
    });
    expect(outcome.status).toBe('ignored');
    expect(asked).toEqual([]);
  });

  it('ignores a pull request while proactive review is off, with no owner lookup', async () => {
    const pullRequest = await proactiveDelivery();
    await writeFile(join(checkout, '.code-zero.yml'), 'version: 1\n', 'utf8');
    const { owners, asked } = ownersOf({ _tag: 'NotChosen', organizationId: 'org_a' });

    const outcome = await ingestWebhook(pullRequest, { ...options(), owners });

    expect(outcome).toEqual({
      status: 'ignored',
      reason: 'Proactive review is disabled by repository policy',
    });
    expect(asked).toEqual([]);
  });

  it('keeps a self-hosted delivery as deployment work without asking for an owner', async () => {
    const { owners, asked } = ownersOf(
      { _tag: 'NotChosen', organizationId: 'org_a' },
      'self-hosted',
    );
    const outcome = await ingestWebhook(await proactiveDelivery(), { ...options(), owners });
    const [task] = await store.list();
    expect(outcome.status).toBe('accepted');
    expect(task?.organizationId).toBeUndefined();
    expect(task?.evidence?.mode).toBe('suggest');
    expect(asked).toEqual([]);
  });

  it('builds the denied audit record of a refused delivery', () => {
    const at = '2026-12-03T10:00:00.000Z';
    expect(
      webhookRefusalEvent({ reason: 'not chosen', repository: 'acme/app' }, at, 'audit_1'),
    ).toMatchObject({
      id: 'audit_1',
      occurredAt: at,
      actor: { type: 'system', id: 'github-webhook' },
      action: 'task.create',
      outcome: 'denied',
      reason: 'not chosen',
      target: { type: 'repository', id: 'acme/app' },
    });
  });
});

/** Deterministic in-memory storage with the atomic conditional write a KV driver would offer. */
function memoryStorage(): KeyValueStorage {
  const values = new Map<string, unknown>();
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, structuredClone(value));
    },
    getKeys: async (base = '') => [...values.keys()].filter((key) => key.startsWith(base)),
    removeItem: async (key) => {
      values.delete(key);
    },
    setItemIfAbsent: async (key, value) => {
      if (values.has(key)) return false;
      values.set(key, structuredClone(value));
      return true;
    },
  };
}

const issueBaseSha = 'b'.repeat(40);

function issueEvidence(overrides: Partial<EvidenceBundle> = {}): EvidenceBundle {
  return {
    taskId: 'cz_fixture',
    state: 'completed',
    verdict: 'accepted',
    verified: true,
    mode: 'fix',
    trigger: 'issue',
    source: 'github:acme/app#12',
    issue: { owner: 'acme', repo: 'app', number: 12 },
    runner: { kind: 'container', isolated: true, writable: true, network: 'none' },
    findings: [
      {
        id: 'cz_fixture_finding_1',
        title: 'Guard the null return in the loader',
        explanation: 'load() returns null but callers dereference it.',
        severity: 'high',
        confidence: 0.92,
        valid: true,
        evidence: ['`return null;` in src/user.ts'],
        files: ['src/user.ts'],
        verdict: 'accepted',
        location: null,
        rejectionReasons: [],
      },
    ],
    changeRisk: 'behavioral',
    plan: ['Guard the null return'],
    acceptanceCriteria: ['load() never returns null'],
    changedFiles: ['src/user.ts'],
    checks: [
      {
        kind: null,
        command: 'pnpm run test',
        exitCode: 0,
        stdout: 'ok',
        stderr: '',
        durationMs: 10,
      },
    ],
    attempts: 1,
    transitions: [],
    summary: 'Fixed and verified: Guard the null return in the loader',
    ...overrides,
  };
}

const VERIFIED_CONTENT = 'export const load = (): object => ({});\n';
const VERIFIED_CONTENT_BASE64 = Buffer.from(VERIFIED_CONTENT).toString('base64');

function storeIssueTask(
  evidence: EvidenceBundle,
  snapshot: { path: string; contentBase64: string | null }[] | null = evidence.changedFiles.map(
    (path) => ({ path, contentBase64: VERIFIED_CONTENT_BASE64 }),
  ),
): void {
  const timestamp = new Date(0).toISOString();
  tasks.set(evidence.taskId, {
    id: evidence.taskId,
    repository: 'acme/app',
    status: evidence.state,
    createdAt: timestamp,
    updatedAt: timestamp,
    events: [],
    evidence,
    ...(snapshot ? { changedFileSnapshot: snapshot } : {}),
  });
}

/** A deterministic GitHub Git-data API double for the publication flow. */
function fakeGitHubApi(): {
  fetch: typeof globalThis.fetch;
  requests: { method: string; path: string; body: unknown }[];
} {
  const requests: { method: string; path: string; body: unknown }[] = [];
  const responses: Record<string, unknown> = {
    '/repos/acme/app': { default_branch: 'main' },
    '/repos/acme/app/git/ref/heads%2Fmain': { object: { sha: issueBaseSha } },
    [`/repos/acme/app/git/commits/${issueBaseSha}`]: { tree: { sha: 't'.repeat(40) } },
    '/repos/acme/app/git/blobs': { sha: 'f'.repeat(40) },
    '/repos/acme/app/git/trees': { sha: 'e'.repeat(40) },
    '/repos/acme/app/git/commits': { sha: 'c'.repeat(40) },
    '/repos/acme/app/git/refs': { ref: 'created' },
    '/repos/acme/app/pulls': { number: 41, html_url: 'https://github.com/acme/app/pull/41' },
  };
  const handler: typeof globalThis.fetch = async (input, init) => {
    const path = new URL(
      typeof input === 'string' ? input : 'url' in input ? input.url : input.href,
    ).pathname;
    requests.push({
      method: init?.method ?? 'GET',
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    if (!(path in responses)) return new Response('{"message":"missing"}', { status: 404 });
    return new Response(JSON.stringify(responses[path]), { status: 200 });
  };
  return { fetch: handler, requests };
}

describe('openIssuePullRequest', () => {
  it('publishes a verified issue run as an isolated branch and pull request', async () => {
    storeIssueTask(issueEvidence());
    await bindCheckout();

    const github = fakeGitHubApi();
    const outcome = await openIssuePullRequest('cz_fixture', {
      token: 'ghs_token_value',
      checkoutPath: checkout,
      fetch: github.fetch,
    });
    expect(outcome).toEqual({
      opened: true,
      number: 41,
      url: 'https://github.com/acme/app/pull/41',
    });

    // The published contents are the stored verified snapshot, never a fresh checkout read: the
    // checkout holds no such file at all, exactly as after a post-verification mutation. The
    // bytes travel as a base64 blob, so content that is not valid UTF-8 survives unchanged.
    const blob = github.requests.find((request) => request.path === '/repos/acme/app/git/blobs');
    expect(blob?.body).toEqual({ content: VERIFIED_CONTENT_BASE64, encoding: 'base64' });
    const tree = github.requests.find((request) => request.path === '/repos/acme/app/git/trees');
    expect(tree?.body).toMatchObject({
      tree: [{ path: 'src/user.ts', sha: 'f'.repeat(40) }],
    });
    const ref = github.requests.find((request) => request.path === '/repos/acme/app/git/refs');
    expect(ref?.body).toMatchObject({ ref: 'refs/heads/code-zero/issue-12-cz-fixture' });
    const pull = github.requests.find((request) => request.path === '/repos/acme/app/pulls');
    expect(pull?.body).toMatchObject({
      head: 'code-zero/issue-12-cz-fixture',
      base: 'main',
      body: expect.stringContaining('Closes #12.') as unknown,
    });
    // The default branch itself is never updated: the only ref write creates the new branch.
    expect(
      github.requests.filter(
        (request) => request.method !== 'GET' && request.path.includes('heads%2Fmain'),
      ),
    ).toEqual([]);
  });

  it('refuses to publish into a repository the checkout does not track', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_confused' }));
    await bindCheckout('https://github.com/donor/library.git');
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_confused', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toMatchObject({
      opened: false,
      reason: expect.stringContaining('checkout tracks donor/library') as unknown,
    });
    expect(github.requests).toEqual([]);
  });

  it('refuses to publish when the checkout has no trusted identity', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_unbound' }));
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_unbound', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toMatchObject({
      opened: false,
      reason: expect.stringContaining('trusted origin repository') as unknown,
    });
    expect(github.requests).toEqual([]);
  });

  it('refuses to publish a run that stored no immutable snapshot', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_snapshotless' }), null);
    await bindCheckout();
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_snapshotless', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toMatchObject({
      opened: false,
      reason: expect.stringContaining('snapshot') as unknown,
    });
    expect(github.requests).toEqual([]);
  });

  it('refuses to publish an unverified run and sends nothing to GitHub', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_unverified', verified: false }));
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_unverified', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toMatchObject({ opened: false, reason: expect.stringContaining('not verified') });
    expect(github.requests).toEqual([]);
  });

  it('reports a missing token instead of publishing anonymously', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_tokenless' }));
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_tokenless', {
        token: undefined,
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toEqual({ opened: false, reason: 'GITHUB_TOKEN is not configured' });
    expect(github.requests).toEqual([]);
  });

  it('reports an unknown task instead of inventing evidence', async () => {
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_ghost', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
      }),
    ).resolves.toMatchObject({ opened: false, reason: expect.stringContaining('Unknown task') });
    expect(github.requests).toEqual([]);
  });
});

function commentRecorder(): {
  fetch: typeof globalThis.fetch;
  requests: { path: string; body: unknown }[];
} {
  const requests: { path: string; body: unknown }[] = [];
  const handler: typeof globalThis.fetch = async (input, init) => {
    const path = new URL(
      typeof input === 'string' ? input : 'url' in input ? input.url : input.href,
    ).pathname;
    requests.push({
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    return new Response('{"id": 7001}', { status: 201 });
  };
  return { fetch: handler, requests };
}

describe('publishIssueValidation', () => {
  it('posts the verdict back on the issue, for rejection as much as confirmation', async () => {
    storeIssueTask(
      issueEvidence({
        taskId: 'cz_rejected',
        verdict: 'rejected',
        verified: false,
        changedFiles: [],
        summary: 'Rejected the report with evidence',
      }),
    );
    const github = commentRecorder();
    await expect(
      publishIssueValidation('cz_rejected', { token: 'ghs_token_value', fetch: github.fetch }),
    ).resolves.toEqual({ posted: true, commentId: 7001 });
    expect(github.requests[0]?.path).toBe('/repos/acme/app/issues/12/comments');
    expect(github.requests[0]?.body).toMatchObject({
      body: expect.stringContaining('**Not confirmed.**') as unknown,
    });
  });

  it('stays silent for a run that failed before reaching a verdict', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_broken', state: 'failed' }));
    const github = commentRecorder();
    await expect(
      publishIssueValidation('cz_broken', { token: 'ghs_token_value', fetch: github.fetch }),
    ).resolves.toMatchObject({ posted: false });
    expect(github.requests).toEqual([]);
  });

  it('reports a missing token instead of posting anonymously', async () => {
    storeIssueTask(issueEvidence({ taskId: 'cz_comment_tokenless' }));
    const github = commentRecorder();
    await expect(
      publishIssueValidation('cz_comment_tokenless', { token: undefined, fetch: github.fetch }),
    ).resolves.toEqual({ posted: false, reason: 'GITHUB_TOKEN is not configured' });
    expect(github.requests).toEqual([]);
  });
});

type FetchArguments = Parameters<typeof globalThis.fetch>;

function readBody(body: NonNullable<FetchArguments[1]>['body']): Record<string, unknown> {
  if (typeof body !== 'string') return {};
  const parsed: unknown = JSON.parse(body);
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? { ...parsed }
    : {};
}

/** Records what would have been sent to GitHub, so no test needs the network. */
function recordingFetch(): {
  fetch: typeof globalThis.fetch;
  bodies: Record<string, unknown>[];
} {
  const bodies: Record<string, unknown>[] = [];
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    bodies.push(readBody(init?.body));
    return new Response(JSON.stringify({ id: 99 }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetch, bodies };
}

describe('publishEvidence', () => {
  const target = {
    provider: 'github' as const,
    owner: 'acme',
    repo: 'app',
    number: 7,
    baseSha: 'b'.repeat(40),
    headSha: 'a'.repeat(40),
  };

  it('skips publishing rather than faking a check without a token', async () => {
    const result = await runTask({ repository: checkout, feedback: 'x', mode: 'observe' });
    const { fetch, bodies } = recordingFetch();
    await expect(publishEvidence(target, result.id, { token: undefined, fetch })).resolves.toEqual({
      published: false,
      reason: 'GITHUB_TOKEN is not configured',
    });
    expect(bodies).toEqual([]);
  });

  it('reports an unknown task instead of publishing an empty report', async () => {
    const { fetch, bodies } = recordingFetch();
    await expect(
      publishEvidence(target, 'cz_missing', { token: 'ghs_token_value', fetch }),
    ).resolves.toMatchObject({ published: false });
    expect(bodies).toEqual([]);
  });

  it('publishes the stored evidence without claiming an unverified run passed', async () => {
    const result = await runTask({ repository: checkout, feedback: 'x', mode: 'observe' });
    const { fetch, bodies } = recordingFetch();
    await expect(
      publishEvidence(target, result.id, { token: 'ghs_token_value', fetch }),
    ).resolves.toEqual({ published: true });
    expect(bodies[0]).toMatchObject({ head_sha: target.headSha, status: 'completed' });
    expect(bodies[0]?.conclusion).not.toBe('success');
  });

  it('surfaces an explicit degradation on a provider without a neutral state', async () => {
    const result = await runTask({ repository: checkout, feedback: 'x', mode: 'observe' });
    const { fetch, bodies } = recordingFetch();
    const outcome = await publishEvidence({ ...target, provider: 'gitlab' as const }, result.id, {
      token: 'glpat_token_value',
      fetch,
    });
    expect(outcome.published).toBe(true);
    expect(outcome.reason).toContain('no neutral state');
    expect(bodies[0]?.state).toBe('success');
  });

  it('resolves independent credentials for the two Bitbucket products', () => {
    const originalCloud = process.env.BITBUCKET_CLOUD_TOKEN;
    const originalDataCenter = process.env.BITBUCKET_DATA_CENTER_TOKEN;
    try {
      process.env.BITBUCKET_CLOUD_TOKEN = 'cloud-credential';
      process.env.BITBUCKET_DATA_CENTER_TOKEN = 'data-center-credential';
      expect(statusTokenFromEnvironment('bitbucket-cloud')).toBe('cloud-credential');
      expect(statusTokenFromEnvironment('bitbucket-data-center')).toBe('data-center-credential');
    } finally {
      if (originalCloud === undefined) delete process.env.BITBUCKET_CLOUD_TOKEN;
      else process.env.BITBUCKET_CLOUD_TOKEN = originalCloud;
      if (originalDataCenter === undefined) delete process.env.BITBUCKET_DATA_CENTER_TOKEN;
      else process.env.BITBUCKET_DATA_CENTER_TOKEN = originalDataCenter;
    }
  });
});

/**
 * Evidence as a Task stored before the Findings list kept it: one `finding` that carries its own
 * change risk and no location, and Checks without a kind.
 */
function legacyEvidence(overrides: Partial<EvidenceBundle> = {}): Record<string, unknown> {
  const { findings, changeRisk, checks, ...rest } = issueEvidence(overrides);
  const [first] = findings;
  if (!first) throw new Error('The fixture has a Finding');
  const { location: _location, ...finding } = first;
  return {
    ...rest,
    finding: { ...finding, changeRisk },
    checks: checks.map(({ kind: _kind, ...check }) => check),
  };
}

/** A store whose storage holds `evidence` exactly as a Task written before the change held it. */
async function legacyStore(evidence: Record<string, unknown>): Promise<TaskStore> {
  const storage = memoryStorage();
  const taskId = String(evidence.taskId);
  const timestamp = new Date(0).toISOString();
  await storage.setItem(`tasks:${taskId}`, {
    id: taskId,
    repository: 'acme/app',
    status: evidence.state,
    createdAt: timestamp,
    updatedAt: timestamp,
    events: [],
    evidence,
    changedFileSnapshot: [{ path: 'src/user.ts', contentBase64: VERIFIED_CONTENT_BASE64 }],
  });
  return new PersistentTaskStore(storage, []);
}

describe('publishing a Task stored before the Findings list', () => {
  const target = {
    provider: 'github' as const,
    owner: 'acme',
    repo: 'app',
    number: 7,
    baseSha: 'b'.repeat(40),
    headSha: 'a'.repeat(40),
  };

  it('publishes its evidence with its one Finding', async () => {
    const store = await legacyStore(legacyEvidence({ taskId: 'cz_legacy' }));
    const { fetch, bodies } = recordingFetch();
    await expect(
      publishEvidence(target, 'cz_legacy', { token: 'ghs_token_value', fetch, store }),
    ).resolves.toEqual({ published: true });
    expect(bodies.at(-1)).toMatchObject({
      output: {
        text: expect.stringMatching(LEGACY_REPORT) as unknown,
      },
    });
  });

  it('reports its verdict back on the issue', async () => {
    const store = await legacyStore(legacyEvidence({ taskId: 'cz_legacy_comment' }));
    const github = commentRecorder();
    await expect(
      publishIssueValidation('cz_legacy_comment', {
        token: 'ghs_token_value',
        fetch: github.fetch,
        store,
      }),
    ).resolves.toEqual({ posted: true, commentId: 7001 });
  });

  it('opens its pull request', async () => {
    const store = await legacyStore(legacyEvidence({ taskId: 'cz_legacy_pull' }));
    await bindCheckout();
    const github = fakeGitHubApi();
    await expect(
      openIssuePullRequest('cz_legacy_pull', {
        token: 'ghs_token_value',
        checkoutPath: checkout,
        fetch: github.fetch,
        store,
      }),
    ).resolves.toMatchObject({ opened: true, number: 41 });
  });
});
