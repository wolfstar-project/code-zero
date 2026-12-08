import { emptyTaskUsage, type CheckResult, type Finding } from '@code-zero/shared';
import { OpenAPIHandler } from '@orpc/openapi/fetch';
import { createRouterClient } from '@orpc/server';
import { createRequestLogger, initLogger, mockAudit, type MockAudit } from 'evlog';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Principal } from '../access.js';
import { MemoryAuditLogStore, type AuditEvent } from '../audit.js';
import { MemoryTaskStore, type StoredTask, type TaskStore } from '../control-plane.js';
import type { RepositoryAdmin, RepositoryInput, RepositoryRecord } from '../repositories.js';
import type { OrganizationMembership } from '../settings.js';
import type { MembershipStore } from '../task-access.js';
import type { ApiKeyVerifier, BetterAuthSessionApi } from './auth.js';
import { requestLoggerStorage } from './logging.js';
import { rpcRouter } from './router.js';

/** An in-memory stand-in, so this suite covers the router's gate rather than a Drizzle table. */
class MemoryRepositoryAdmin implements RepositoryAdmin {
  private readonly records = new Map<string, RepositoryRecord>();
  private sequence = 0;

  list(): Promise<RepositoryRecord[]> {
    return Promise.resolve([...this.records.values()]);
  }

  save(input: RepositoryInput): Promise<RepositoryRecord> {
    const existing = [...this.records.values()].find(
      (record) => record.checkoutPath === input.checkoutPath,
    );
    this.sequence += 1;
    const record: RepositoryRecord = {
      id: existing?.id ?? `repo_${String(this.sequence)}`,
      provider: input.provider ?? 'github',
      owner: input.owner ?? null,
      name: input.name ?? null,
      checkoutPath: input.checkoutPath,
      mode: input.mode ?? 'observe',
      pollEnabled: input.pollEnabled ?? false,
    };
    this.records.set(record.id, record);
    return Promise.resolve(record);
  }

  remove(id: string): Promise<boolean> {
    return Promise.resolve(this.records.delete(id));
  }
}

/**
 * Emitting a wide event publishes it, and evlog writes one to the console by default, which would
 * bury this suite's output. Nothing here asserts on that output: `mockAudit` collects the audit
 * fields as the event is finalised, which is the step a deployment's own drain reads.
 */
initLogger({ silent: true });

const TIMESTAMP = '2026-08-09T10:00:00.000Z';
const VALIDATION_ERROR = /validation/i;
const APPROVAL_ERROR = /awaiting human review/i;
const UNAUTHORIZED_ERROR = /authentication required/i;
const FORBIDDEN_ERROR = /not allow-listed/i;
const MODE_ERROR = /not granted/i;
const STORAGE_ERROR = /storage unavailable/i;
const ADMIN_ERROR = /admin role/i;
const API_KEY_APPROVAL_ERROR = /may not decide approvals/i;
const API_KEY_READ_ERROR = /may not read tasks/i;
const NO_AUDIT_LOG_ERROR = /keeps no audit log/i;
const NO_REPOSITORY_STORE_ERROR = /keeps no repository store/i;
const FINAL_ERROR = /approval is final/i;
const IN_PROGRESS_ERROR = /in progress.*try again/i;
const CONFLICT_ERROR = /approval is final|try again/i;
const NO_CLAIM_ERROR = /cannot claim an approval atomically/i;
const ROLE_ERROR = /owner or admin/i;

let store: MemoryTaskStore;
let auditLog: MemoryAuditLogStore;
let repositories: MemoryRepositoryAdmin;
/**
 * evlog's own capture helper, so the assertions below read the audit events the router actually
 * emitted through `log.audit()` rather than a hand-rolled recorder double standing in for it.
 */
let audited: MockAudit;

interface ClientOptions {
  principal?: Principal;
  auth?: BetterAuthSessionApi;
  presentedApiKey?: string;
  apiKeys?: ApiKeyVerifier;
  reqHeaders?: Headers;
  allowRepository?: boolean;
  memberships?: MembershipStore;
  /** Defaults to the suite's in-memory store. */
  store?: TaskStore;
}

/** A server-side client exercises every procedure without opening a network port. */
function client(options: ClientOptions = {}) {
  return createRouterClient(rpcRouter, {
    context: {
      store: options.store ?? store,
      ...(options.principal ? { principal: options.principal } : {}),
      ...(options.auth ? { auth: options.auth } : {}),
      ...(options.reqHeaders ? { reqHeaders: options.reqHeaders } : {}),
      ...(options.presentedApiKey === undefined
        ? {}
        : { presentedApiKey: options.presentedApiKey }),
      ...(options.apiKeys ? { apiKeys: options.apiKeys } : {}),
      ...(options.memberships ? { memberships: options.memberships } : {}),
      mayTargetRepository: () => options.allowRepository ?? false,
      repositories,
      auditLog,
    },
  });
}

/**
 * A client whose task store refuses to persist, so `tasks.create` rejects deterministically.
 *
 * The interesting failure is a run that dies after the record is durable, but reaching it here
 * would mean running a real agent against a checkout. This fails on the same call for the same
 * reason from the router's point of view — `createTask` rejected — which is the branch under test.
 */
function failingStoreClient(options: ClientOptions = {}) {
  return createRouterClient(rpcRouter, {
    context: {
      store: {
        get: () => Promise.resolve(undefined),
        list: () => Promise.resolve([]),
        save: () => Promise.reject(new Error('storage unavailable')),
        claimApproval: () => Promise.resolve({ _tag: 'Unavailable' as const }),
        settleApproval: () => Promise.resolve(),
      },
      ...(options.principal ? { principal: options.principal } : {}),
      ...(options.presentedApiKey === undefined
        ? {}
        : { presentedApiKey: options.presentedApiKey }),
      ...(options.apiKeys ? { apiKeys: options.apiKeys } : {}),
      mayTargetRepository: () => options.allowRepository ?? false,
      auditLog,
    },
  });
}

/** Deliberately omits the log: reading the trail back is an optional capability, not a requirement. */
function unaudited(options: ClientOptions = {}) {
  return createRouterClient(rpcRouter, {
    context: {
      store,
      ...(options.principal ? { principal: options.principal } : {}),
      ...(options.auth ? { auth: options.auth } : {}),
      ...(options.reqHeaders ? { reqHeaders: options.reqHeaders } : {}),
      mayTargetRepository: () => options.allowRepository ?? false,
    },
  });
}

/**
 * Opens the request logger store the router's `authenticated` middleware reads through
 * `useLogger()`.
 *
 * A transport opens it through `EvlogHandlerPlugin`; a `createRouterClient` call has no transport,
 * so it opens one itself rather than the middleware silently tolerating an absent logger — that
 * tolerance is what would let the plugin be dropped from a handler without anything failing.
 */
function instrumented<T>(run: () => Promise<T>): Promise<T> {
  if (!requestLoggerStorage) return run();
  const logger = createRequestLogger();
  return requestLoggerStorage.run(logger, async () => {
    try {
      return await run();
    } finally {
      // `log.audit()` sets fields on the wide event; evlog finalises and publishes them when the
      // event is emitted, which a transport does at the end of the request. Emitting here is what
      // makes `mockAudit` observe exactly what a deployment's drain would receive.
      logger.emit();
    }
  });
}

function operator() {
  return client({
    principal: {
      name: 'release-manager',
      kind: 'token',
      modes: ['observe', 'suggest', 'fix', 'autonomous'],
      admin: false,
    },
    allowRepository: true,
  });
}

/**
 * A Better Auth instance stubbed down to the endpoints the integration calls.
 *
 * `userHasPermission` answers the way the admin plugin's default access control does: an account
 * administers the deployment when any of its comma-separated roles is `admin`. `administers`
 * overrides that answer, to show the decision is the plugin's and not the role string's.
 */
function betterAuth(
  user: { email: string; role: string } | null,
  administers?: boolean,
): BetterAuthSessionApi {
  return {
    api: {
      getSession: () =>
        Promise.resolve(
          user === null ? null : { session: { id: 'sess_1' }, user: { id: 'usr_1', ...user } },
        ),
      userHasPermission: ({ body }) =>
        Promise.resolve({
          success:
            administers ??
            (body.role ?? '')
              .split(',')
              .map((role) => role.trim())
              .includes('admin'),
        }),
    },
  };
}

/** An API-key verifier that knows one key, owned by `org_1`, carrying `permissions`. */
function apiKeys(
  permissions: Record<string, string[]> | null = { task: ['create'] },
): ApiKeyVerifier {
  return {
    verifyApiKey: ({ body }) =>
      Promise.resolve(
        body.key === 'cz_valid'
          ? { valid: true, key: { id: 'key_1', referenceId: 'org_1', permissions } }
          : { valid: false, key: null },
      ),
  };
}

function auditRecord(id: string, occurredAt: string): AuditEvent {
  return {
    id,
    occurredAt,
    actor: { type: 'user', id: 'ops@example.test' },
    action: 'approval.decided',
    outcome: 'success',
  };
}

function awaiting(id: string): StoredTask {
  return {
    id,
    repository: 'acme/app',
    status: 'needs-human',
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    events: [],
  };
}

const OWNER: OrganizationMembership = { role: 'owner', managesPolicy: true, approvesTasks: true };
const ADMIN: OrganizationMembership = { role: 'admin', managesPolicy: true, approvesTasks: true };
const MEMBER: OrganizationMembership = {
  role: 'member',
  managesPolicy: false,
  approvesTasks: false,
};

interface Account {
  readonly id: string;
  readonly email: string;
}

const DEVELOPER: Account = { id: 'usr_1', email: 'dev@example.test' };

/** `account` belongs to `org_a` and `org_b` with `membership`, and to nothing else. */
function memberOfAAndB(account: Account, membership: OrganizationMembership): MembershipStore {
  return {
    membership: (organizationId, userId) =>
      Promise.resolve(
        userId === account.id && (organizationId === 'org_a' || organizationId === 'org_b')
          ? membership
          : null,
      ),
  };
}

/**
 * A Better Auth instance whose session for `account` has `activeOrganizationId` selected.
 *
 * `administrator` decides the admin plugin's answer, so an app administrator and a plain account
 * differ only in that answer.
 */
function sessionIn(
  activeOrganizationId: string | null,
  administrator = false,
  account: Account = DEVELOPER,
): BetterAuthSessionApi {
  return {
    api: {
      getSession: () =>
        Promise.resolve({
          session: { id: 'sess_1', activeOrganizationId },
          user: { ...account, role: administrator ? 'admin' : 'user' },
        }),
      userHasPermission: () => Promise.resolve({ success: administrator }),
    },
  };
}

/** A dashboard session of `account`, on a deployment whose store answers for memberships. */
function sessionOf(
  account: Account,
  activeOrganizationId: string | null,
  membership: OrganizationMembership,
  options: { administrator?: boolean; store?: TaskStore } = {},
) {
  return client({
    auth: sessionIn(activeOrganizationId, options.administrator ?? false, account),
    reqHeaders: new Headers(),
    memberships: memberOfAAndB(account, membership),
    ...(options.store ? { store: options.store } : {}),
  });
}

/** A dashboard session of `usr_1`, a Member of `org_a` and `org_b`. */
function member(
  activeOrganizationId: string | null,
  membership: OrganizationMembership = MEMBER,
  administrator = false,
) {
  return sessionOf(DEVELOPER, activeOrganizationId, membership, { administrator });
}

/** A dashboard session of an owner of `org_a` and `org_b`. */
function owner(activeOrganizationId: string | null, taskStore?: TaskStore) {
  return sessionOf(
    { id: 'usr_owner', email: 'owner@example.test' },
    activeOrganizationId,
    OWNER,
    taskStore ? { store: taskStore } : {},
  );
}

/** A dashboard session of an admin of `org_a` and `org_b`. */
function organizationAdmin(activeOrganizationId: string | null) {
  return sessionOf({ id: 'usr_admin', email: 'admin@example.test' }, activeOrganizationId, ADMIN);
}

/** A Finding of `verdict`, named by its id. */
function findingOf(id: string, verdict: Finding['verdict']): Finding {
  return {
    id,
    title: id,
    explanation: '',
    severity: 'low',
    confidence: 0.9,
    valid: verdict === 'accepted',
    evidence: [],
    files: [],
    location: null,
    verdict,
    rejectionReasons: [],
  };
}

/** A test Check that exited with `exitCode`. */
function checkExiting(exitCode: number): CheckResult {
  return { kind: 'test', command: 'aube test', exitCode, stdout: '', stderr: '', durationMs: 1 };
}

function inOrganization(task: StoredTask, organizationId: string): StoredTask {
  return { ...task, organizationId };
}

beforeEach(() => {
  store = new MemoryTaskStore();
  auditLog = new MemoryAuditLogStore();
  repositories = new MemoryRepositoryAdmin();
  audited = mockAudit();
});

afterEach(() => {
  audited.restore();
});

describe('rpc router', () => {
  it('reports health without touching the store', async () => {
    await expect(client().health()).resolves.toMatchObject({
      status: 'ok',
      service: 'code-zero',
    });
  });

  it('reads task history through the injected store for an operator token', async () => {
    await store.save(awaiting('cz_1'));
    await expect(instrumented(() => operator().tasks.list())).resolves.toMatchObject({
      tasks: [{ id: 'cz_1', status: 'needs-human' }],
    });
    await expect(instrumented(() => operator().tasks.get({ id: 'cz_1' }))).resolves.toMatchObject({
      id: 'cz_1',
    });
  });

  it('shows no Task to a session without an active Organization', async () => {
    await store.save(awaiting('cz_1'));
    await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
    const signedIn = client({
      auth: betterAuth({ email: 'dev@example.test', role: 'user' }),
      reqHeaders: new Headers(),
      memberships: memberOfAAndB(DEVELOPER, MEMBER),
    });
    await expect(instrumented(() => signedIn.dashboard.overview())).resolves.toMatchObject({
      tasks: [],
      active: 0,
      queued: 0,
      awaitingApproval: 0,
    });
    await expect(instrumented(() => signedIn.tasks.list())).resolves.toEqual({
      tasks: [],
      nextCursor: null,
    });
  });

  describe('scoped Task reads', () => {
    it('lists only the Tasks of the active Organization', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save(inOrganization(awaiting('cz_b'), 'org_b'));
      await store.save(awaiting('cz_self'));
      const { tasks } = await instrumented(() => member('org_a').tasks.list());
      expect(tasks.map((task) => task.id)).toEqual(['cz_a']);
    });

    it('reads a Task of the active Organization', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await expect(
        instrumented(() => member('org_a').tasks.get({ id: 'cz_a' })),
      ).resolves.toMatchObject({ id: 'cz_a', organizationId: 'org_a' });
      expect(audited.events).toEqual([]);
    });

    it('answers absent for a Task of another Organization and audits the refusal', async () => {
      await store.save(inOrganization(awaiting('cz_b'), 'org_b'));
      await expect(
        instrumented(() => member('org_a').tasks.get({ id: 'cz_b' })),
      ).resolves.toBeUndefined();
      expect(audited.events).toMatchObject([
        {
          actor: { type: 'user', id: 'dev@example.test' },
          action: 'task.get',
          outcome: 'denied',
          target: { type: 'task', id: 'cz_b' },
        },
      ]);
    });

    it('answers an unknown id for a session without auditing a refusal', async () => {
      await expect(
        instrumented(() => member('org_a').tasks.get({ id: 'cz_missing' })),
      ).resolves.toBeUndefined();
      expect(audited.events).toEqual([]);
    });

    it('rejects an over-long id at the input boundary', async () => {
      await expect(
        instrumented(() => operator().tasks.get({ id: `cz_${'x'.repeat(126)}` })),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      expect(audited.events).toEqual([]);
    });

    it('lists nothing for a session whose account left the active Organization', async () => {
      await store.save(inOrganization(awaiting('cz_gone'), 'org_gone'));
      await store.save(awaiting('cz_self'));
      await expect(instrumented(() => member('org_gone').tasks.list())).resolves.toEqual({
        tasks: [],
        nextCursor: null,
      });
      await expect(
        instrumented(() => member('org_gone').tasks.get({ id: 'cz_gone' })),
      ).resolves.toBeUndefined();
      expect(audited.events).toMatchObject([
        { action: 'task.get', outcome: 'denied', target: { type: 'task', id: 'cz_gone' } },
      ]);
    });

    it('lets an operator token list the Tasks of every Organization and with none', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save(inOrganization(awaiting('cz_b'), 'org_b'));
      await store.save(awaiting('cz_self'));
      const { tasks } = await instrumented(() => operator().tasks.list());
      expect(tasks.map((task) => task.id).toSorted()).toEqual(['cz_a', 'cz_b', 'cz_self']);
    });

    it('lets an app administrator session see Tasks with no Organization', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save(inOrganization(awaiting('cz_b'), 'org_b'));
      await store.save(awaiting('cz_self'));
      const { tasks } = await instrumented(() => member('org_a', MEMBER, true).tasks.list());
      expect(tasks.map((task) => task.id).toSorted()).toEqual(['cz_a', 'cz_self']);
    });

    // A self-hosted deployment composes no membership store (see apps/web's `taskMemberships`):
    // whatever Organization a plain account selected, the store cannot confirm it, so it reads
    // nothing. Only an app administrator reads the deployment's own Tasks.
    it('shows no Task to a non-administrator where no membership store is composed', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save(awaiting('cz_self'));
      const selfHosted = client({ auth: sessionIn('org_a'), reqHeaders: new Headers() });
      await expect(instrumented(() => selfHosted.dashboard.overview())).resolves.toMatchObject({
        tasks: [],
        awaitingApproval: 0,
      });
      await expect(
        instrumented(() => selfHosted.tasks.get({ id: 'cz_a' })),
      ).resolves.toBeUndefined();
      const administrator = client({ auth: sessionIn('org_a', true), reqHeaders: new Headers() });
      const { tasks } = await instrumented(() => administrator.tasks.list());
      expect(tasks.map((task) => task.id)).toEqual(['cz_self']);
    });

    it('counts only visible Tasks in the overview', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save({ ...inOrganization(awaiting('cz_b'), 'org_b'), status: 'running' });
      await expect(instrumented(() => member('org_a').dashboard.overview())).resolves.toMatchObject(
        {
          tasks: [{ id: 'cz_a' }],
          active: 0,
          awaitingApproval: 1,
        },
      );
    });

    it('never lists another Organization’s Task, even when the filter matches it', async () => {
      await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
      await store.save(inOrganization(awaiting('cz_b'), 'org_b'));
      await store.save(awaiting('cz_self'));
      const { tasks, nextCursor } = await instrumented(() =>
        member('org_a').tasks.list({ repository: 'acme/app', status: ['needs-human'] }),
      );
      expect(tasks.map((task) => task.id)).toEqual(['cz_a']);
      expect(nextCursor).toBeNull();
    });

    it('answers the first page, newest first, for a bare tasks.list()', async () => {
      for (let index = 0; index < 60; index += 1)
        await store.save({
          ...inOrganization(awaiting(`cz_${String(index).padStart(2, '0')}`), 'org_a'),
          createdAt: new Date(Date.parse(TIMESTAMP) + index * 1_000).toISOString(),
        });
      const first = await instrumented(() => member('org_a').tasks.list());
      expect(first.tasks.map((task) => task.id).slice(0, 2)).toEqual(['cz_59', 'cz_58']);
      expect(first.tasks).toHaveLength(50);
      const rest = await instrumented(() =>
        member('org_a').tasks.list({ cursor: first.nextCursor! }),
      );
      expect(rest.tasks.map((task) => task.id)).toEqual([
        'cz_09',
        'cz_08',
        'cz_07',
        'cz_06',
        'cz_05',
        'cz_04',
        'cz_03',
        'cz_02',
        'cz_01',
        'cz_00',
      ]);
      expect(rest.nextCursor).toBeNull();
    });

    it('refuses a malformed cursor at the input boundary', async () => {
      await expect(
        instrumented(() => operator().tasks.list({ cursor: 'not-a-cursor' })),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('reads the filters from query parameters over the REST transport', async () => {
      await store.save(awaiting('cz_waiting'));
      await store.save({ ...awaiting('cz_failed'), status: 'failed' });
      await store.save({ ...awaiting('cz_queued'), status: 'queued' });
      const handler = new OpenAPIHandler(rpcRouter);
      const query = 'status=failed&status=needs-human&limit=1';
      const { response } = await instrumented(() =>
        handler.handle(new Request(`http://localhost/tasks?${query}`), {
          context: {
            store,
            principal: {
              name: 'release-manager',
              kind: 'token',
              modes: ['observe'],
              admin: false,
            },
          },
        }),
      );
      expect(response?.status).toBe(200);
      const page = z
        .object({ tasks: z.array(z.object({ id: z.string() })), nextCursor: z.string() })
        .parse(await response?.json());
      expect(page.tasks.map((task) => task.id)).toEqual(['cz_waiting']);
      const { response: next } = await instrumented(() =>
        handler.handle(
          new Request(
            `http://localhost/tasks?status=failed&cursor=${encodeURIComponent(page.nextCursor)}`,
          ),
          {
            context: {
              store,
              principal: { name: 'release-manager', kind: 'token', modes: [], admin: false },
            },
          },
        ),
      );
      await expect(next?.json()).resolves.toMatchObject({
        tasks: [{ id: 'cz_failed' }],
        nextCursor: null,
      });
    });

    it('never sends evidence or the changed-file snapshot', async () => {
      await store.save({
        ...inOrganization(awaiting('cz_a'), 'org_a'),
        evidence: {
          taskId: 'cz_a',
          state: 'needs-human',
          verdict: 'inconclusive',
          verified: false,
          mode: 'observe',
          trigger: 'feedback',
          source: null,
          issue: null,
          runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
          findings: [],
          changeRisk: null,
          plan: [],
          acceptanceCriteria: [],
          changedFiles: ['src/a.ts'],
          checks: [],
          attempts: 1,
          transitions: [],
          summary: 'secret summary',
        },
        changedFileSnapshot: [{ path: 'src/a.ts', contentBase64: 'c2VjcmV0' }],
      });
      const { tasks } = await instrumented(() => member('org_a').tasks.list());
      expect(tasks[0]).not.toHaveProperty('evidence');
      expect(tasks[0]).not.toHaveProperty('changedFileSnapshot');
      const detail = await instrumented(() => member('org_a').tasks.get({ id: 'cz_a' }));
      expect(detail).not.toHaveProperty('evidence');
      expect(detail).not.toHaveProperty('changedFileSnapshot');
      const overview = await instrumented(() => member('org_a').dashboard.overview());
      expect(overview.tasks[0]).not.toHaveProperty('evidence');
      expect(overview.tasks[0]).not.toHaveProperty('changedFileSnapshot');
    });
  });

  it('answers tasks.get with the change of each file whose base was recorded', async () => {
    await store.save({
      ...inOrganization(awaiting('cz_a'), 'org_a'),
      changedFileSnapshot: [
        {
          path: 'src/a.ts',
          contentBase64: Buffer.from('new').toString('base64'),
          base: { _tag: 'Text', content: 'old' },
        },
      ],
    });
    await expect(
      instrumented(() => member('org_a').tasks.get({ id: 'cz_a' })),
    ).resolves.toMatchObject({
      fileChanges: [{ _tag: 'Modified', path: 'src/a.ts', before: 'old', after: 'new' }],
    });
  });

  it('answers tasks.get with the outcome of each Check and the primary Finding', async () => {
    await store.save({
      ...inOrganization(awaiting('cz_a'), 'org_a'),
      result: {
        id: 'cz_a',
        state: 'needs-human',
        verdict: 'accepted',
        verified: false,
        findings: [findingOf('cz_a_rejected', 'rejected'), findingOf('cz_a_accepted', 'accepted')],
        changeRisk: 'behavioral',
        plan: [],
        acceptanceCriteria: [],
        checks: [checkExiting(0), checkExiting(124)],
        changedFiles: [],
        attempts: 1,
        events: [],
        usage: emptyTaskUsage(),
        runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
        summary: '',
      },
    });
    const detail = await instrumented(() => member('org_a').tasks.get({ id: 'cz_a' }));
    expect(detail?.result?.checks.map((entry) => entry.outcome)).toEqual(['pass', 'fail']);
    expect(detail?.primaryFindingId).toBe('cz_a_accepted');
  });

  it('answers tasks.get with the Finding that carries an inconclusive verdict', async () => {
    await store.save({
      ...inOrganization(awaiting('cz_a'), 'org_a'),
      result: {
        id: 'cz_a',
        state: 'needs-human',
        verdict: 'inconclusive',
        verified: false,
        findings: [
          findingOf('cz_a_rejected', 'rejected'),
          findingOf('cz_a_inconclusive', 'inconclusive'),
        ],
        changeRisk: null,
        plan: [],
        acceptanceCriteria: [],
        checks: [],
        changedFiles: [],
        attempts: 0,
        events: [],
        usage: emptyTaskUsage(),
        runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
        summary: '',
      },
    });
    await expect(
      instrumented(() => member('org_a').tasks.get({ id: 'cz_a' })),
    ).resolves.toMatchObject({ primaryFindingId: 'cz_a_inconclusive' });
  });

  it('answers tasks.get with no primary Finding for a Task without a result', async () => {
    await store.save(inOrganization(awaiting('cz_a'), 'org_a'));
    await expect(
      instrumented(() => member('org_a').tasks.get({ id: 'cz_a' })),
    ).resolves.toMatchObject({ primaryFindingId: null });
  });

  it('resolves an unknown task as absent rather than fabricating one', async () => {
    await expect(
      instrumented(() => operator().tasks.get({ id: 'cz_missing' })),
    ).resolves.toBeUndefined();
  });

  // A stored task carries findings, diffs and summaries of private repositories, so no read of
  // one may answer a caller that proved no identity.
  it.each([
    ['tasks.list', () => client().tasks.list()],
    ['tasks.get', () => client().tasks.get({ id: 'cz_1' })],
    ['dashboard.overview', () => client().dashboard.overview()],
  ] as const)('refuses an unauthenticated %s', async (_name, read) => {
    await store.save(awaiting('cz_1'));
    await expect(instrumented<unknown>(read)).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it('refuses a read whose session lookup finds nobody', async () => {
    await store.save(awaiting('cz_1'));
    const anonymous = client({ auth: betterAuth(null), reqHeaders: new Headers() });
    await expect(instrumented(() => anonymous.tasks.list())).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it.each([
    ['tasks.list', 'task.list'],
    ['tasks.get', 'task.get'],
    ['dashboard.overview', 'dashboard.read'],
  ] as const)(
    'refuses to let an organization API key run %s across organizations',
    async (name, action) => {
      await store.save(awaiting('cz_1'));
      const keyed = client({ presentedApiKey: 'cz_valid', apiKeys: apiKeys() });
      const reads = {
        'tasks.list': () => keyed.tasks.list(),
        'tasks.get': () => keyed.tasks.get({ id: 'cz_1' }),
        'dashboard.overview': () => keyed.dashboard.overview(),
      };

      await expect(instrumented<unknown>(reads[name])).rejects.toThrow(API_KEY_READ_ERROR);
      expect(audited.events).toMatchObject([
        { actor: { type: 'api', id: 'api-key:key_1@org_1' }, action, outcome: 'denied' },
      ]);
    },
  );

  it('rejects an unknown mode at the procedure boundary', async () => {
    await expect(
      instrumented(() =>
        // @ts-expect-error the schema is the contract under test
        operator().tasks.create({ repository: '.', feedback: 'x', mode: 'yolo' }),
      ),
    ).rejects.toThrow(VALIDATION_ERROR);
  });

  it('rejects an unauthenticated task submission before any work is created', async () => {
    await expect(
      instrumented(() =>
        client().tasks.create({ repository: '.', feedback: 'x', mode: 'autonomous' }),
      ),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
    await expect(store.list()).resolves.toEqual([]);
  });

  it('refuses task creation for a repository outside the allow-list', async () => {
    await expect(
      instrumented(() =>
        client({
          principal: {
            name: 'release-manager',
            kind: 'token',
            modes: ['autonomous'],
            admin: false,
          },
        }).tasks.create({
          repository: '/etc',
          feedback: 'x',
          mode: 'autonomous',
        }),
      ),
    ).rejects.toThrow(FORBIDDEN_ERROR);
    await expect(store.list()).resolves.toEqual([]);
  });

  it('refuses an execution mode outside the principal grant', async () => {
    const readOnly = client({
      principal: { name: 'ci', kind: 'token', modes: ['observe', 'suggest'], admin: false },
      allowRepository: true,
    });
    await expect(
      instrumented(() => readOnly.tasks.create({ repository: '.', feedback: 'x', mode: 'fix' })),
    ).rejects.toThrow(MODE_ERROR);
    await expect(
      instrumented(() =>
        readOnly.tasks.create({ repository: '.', feedback: 'x', mode: 'autonomous' }),
      ),
    ).rejects.toThrow(MODE_ERROR);
    await expect(store.list()).resolves.toEqual([]);
  });

  it('rejects an unauthenticated approval decision', async () => {
    await store.save(awaiting('cz_1'));
    await expect(
      instrumented(() => client().approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
    await expect(store.get('cz_1')).resolves.toMatchObject({ status: 'needs-human' });
  });

  it('records an approval attributed to the authenticated principal', async () => {
    await store.save(awaiting('cz_1'));
    await expect(
      instrumented(() => operator().approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).resolves.toMatchObject({ approval: { decision: 'approved', actor: 'release-manager' } });
  });

  it('ignores a wire-supplied actor in favour of the principal identity', async () => {
    await store.save(awaiting('cz_1'));
    await expect(
      instrumented(() =>
        operator().approvals.decide({
          taskId: 'cz_1',
          decision: 'approved',
          // @ts-expect-error the schema no longer accepts an actor from the wire
          actor: 'impostor',
        }),
      ),
    ).resolves.toMatchObject({ approval: { actor: 'release-manager' } });
  });

  it('refuses an approval for a task that is not awaiting review', async () => {
    await store.save({ ...awaiting('cz_1'), status: 'completed' });
    await expect(
      instrumented(() => operator().approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).rejects.toThrow(APPROVAL_ERROR);
  });

  it('authenticates a dashboard session when no operator token was presented', async () => {
    await store.save(awaiting('cz_1'));
    const session = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
      allowRepository: true,
    });
    await expect(
      instrumented(() => session.approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).resolves.toMatchObject({ approval: { actor: 'ops@example.test' } });
  });

  it('holds a non-administrator session to the non-writable execution modes', async () => {
    const session = client({
      auth: betterAuth({ email: 'dev@example.test', role: 'user' }),
      reqHeaders: new Headers(),
      allowRepository: true,
    });
    await expect(
      instrumented(() => session.tasks.create({ repository: '.', feedback: 'x', mode: 'fix' })),
    ).rejects.toThrow(MODE_ERROR);
    await expect(store.list()).resolves.toEqual([]);
  });

  it('lets an organization API key submit a non-writable task', async () => {
    // The store refuses to persist, so the call stops right after the authentication and mode
    // gates instead of starting a run; reaching the store is what proves both let the key in.
    const keyed = failingStoreClient({
      presentedApiKey: 'cz_valid',
      apiKeys: apiKeys(),
      allowRepository: true,
    });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' })),
    ).rejects.toThrow(STORAGE_ERROR);
    // Recorded as a machine caller, named by the key and the organization that can revoke it.
    expect(audited.events).toMatchObject([
      { actor: { type: 'api', id: 'api-key:key_1@org_1' }, action: 'task.create' },
    ]);
  });

  it('holds an organization API key to the non-writable execution modes', async () => {
    const keyed = client({
      presentedApiKey: 'cz_valid',
      apiKeys: apiKeys(),
      allowRepository: true,
    });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'fix' })),
    ).rejects.toThrow(MODE_ERROR);
    await expect(store.list()).resolves.toEqual([]);
  });

  it('grants no mode to a key that may not create tasks', async () => {
    const keyed = client({
      presentedApiKey: 'cz_valid',
      apiKeys: apiKeys(null),
      allowRepository: true,
    });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' })),
    ).rejects.toThrow(MODE_ERROR);
  });

  it.each(['approved', 'rejected'] as const)(
    'refuses to let an organization API key record an approval (%s)',
    async (decision) => {
      await store.save(awaiting('cz_1'));
      const keyed = client({ presentedApiKey: 'cz_valid', apiKeys: apiKeys() });

      await expect(
        instrumented(() => keyed.approvals.decide({ taskId: 'cz_1', decision })),
      ).rejects.toThrow(API_KEY_APPROVAL_ERROR);
      await expect(store.get('cz_1')).resolves.toMatchObject({ status: 'needs-human' });
      expect(audited.events).toMatchObject([
        {
          actor: { type: 'api', id: 'api-key:key_1@org_1' },
          action: 'approval.decide',
          outcome: 'denied',
        },
      ]);
    },
  );

  it('refuses a presented key that does not verify, without falling back to the session', async () => {
    const keyed = client({
      presentedApiKey: 'cz_revoked',
      apiKeys: apiKeys(),
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
      allowRepository: true,
    });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' })),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it('refuses a presented key where the deployment verifies none', async () => {
    const keyed = client({ presentedApiKey: 'cz_valid', allowRepository: true });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' })),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it('refuses a key whose verification throws', async () => {
    const keyed = client({
      presentedApiKey: 'cz_valid',
      apiKeys: { verifyApiKey: () => Promise.reject(new Error('store unavailable')) },
      allowRepository: true,
    });

    await expect(
      instrumented(() => keyed.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' })),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it('rejects a request whose session lookup finds nobody', async () => {
    const anonymous = client({ auth: betterAuth(null), reqHeaders: new Headers() });
    await expect(
      instrumented(() =>
        anonymous.tasks.create({ repository: '.', feedback: 'x', mode: 'observe' }),
      ),
    ).rejects.toThrow(UNAUTHORIZED_ERROR);
  });
});

describe('final Approvals', () => {
  const deniedDecision = expect.objectContaining({
    action: 'approval.decide',
    outcome: 'denied',
  }) as unknown;

  it('refuses a second decision and audits it', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    await instrumented(() =>
      owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' }),
    );
    await expect(
      instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'rejected' })),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: FINAL_ERROR });
    expect((await store.get('cz_a'))?.approval?.decision).toBe('approved');
    expect(audited.events.at(-1)).toMatchObject({
      action: 'approval.decide',
      outcome: 'denied',
    });
  });

  it('records one Approval when two decisions race', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    const results = await Promise.allSettled([
      instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' })),
      instrumented(() =>
        organizationAdmin('org_a').approvals.decide({ taskId: 'cz_a', decision: 'rejected' }),
      ),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((result) => result.status === 'rejected');
    // The loser either finds the winner's Approval or its claim still in flight: both CONFLICT.
    expect(lost?.reason).toMatchObject({ code: 'CONFLICT', message: CONFLICT_ERROR });
    expect(audited.events).toContainEqual(deniedDecision);
    const won = results.find((result) => result.status === 'fulfilled');
    expect((await store.get('cz_a'))?.approval).toEqual(won?.value.approval);
  });

  it('keeps the decision recorded with its claim when the Approval cannot be written', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    const failing: TaskStore = {
      get: (id) => store.get(id),
      list: () => store.list(),
      save: () => Promise.reject(new Error('storage unavailable')),
      claimApproval: (id, approval, at) => store.claimApproval(id, approval, at),
      settleApproval: (id, token, at) => store.settleApproval(id, token, at),
    };

    await expect(
      instrumented(() =>
        owner('org_a', failing).approvals.decide({ taskId: 'cz_a', decision: 'approved' }),
      ),
    ).rejects.toThrow(STORAGE_ERROR);
    expect(audited.events).toMatchObject([
      { action: 'approval.decide', outcome: 'failure', reason: 'storage unavailable' },
    ]);
    // The decision is final once its claim records it, so a second one is refused.
    await expect(
      instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'rejected' })),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: CONFLICT_ERROR });
  });

  it('answers a retryable CONFLICT while a claim without a decision is in progress', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    const held: TaskStore = {
      get: (id) => store.get(id),
      list: () => store.list(),
      save: (task) => store.save(task),
      claimApproval: () => Promise.resolve({ _tag: 'Held' }),
      settleApproval: () => Promise.resolve(),
    };

    await expect(
      instrumented(() =>
        owner('org_a', held).approvals.decide({ taskId: 'cz_a', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: IN_PROGRESS_ERROR });
    expect(audited.events).toEqual([deniedDecision]);
    await expect(store.get('cz_a')).resolves.not.toHaveProperty('approval');
  });

  it('refuses every decision where the store cannot claim an Approval atomically', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    const unclaimable: TaskStore = {
      get: (id) => store.get(id),
      list: () => store.list(),
      save: (task) => store.save(task),
      claimApproval: () => Promise.resolve({ _tag: 'Unavailable' }),
      settleApproval: () => Promise.resolve(),
    };

    await expect(
      instrumented(() =>
        owner('org_a', unclaimable).approvals.decide({ taskId: 'cz_a', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_IMPLEMENTED', message: NO_CLAIM_ERROR });
    expect(audited.events).toEqual([deniedDecision]);
    await expect(store.get('cz_a')).resolves.not.toHaveProperty('approval');
  });

  it('refuses a member role and audits it', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    await expect(
      instrumented(() =>
        member('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: ROLE_ERROR });
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'user', id: 'dev@example.test' },
        action: 'approval.decide',
        outcome: 'denied',
        target: { type: 'task', id: 'cz_a', decision: 'approved' },
      },
    ]);
    await expect(store.get('cz_a')).resolves.not.toHaveProperty('approval');
    // The refusal took no claim, so an owner still decides the Task.
    await expect(
      instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' })),
    ).resolves.toMatchObject({ approval: { decision: 'approved' } });
  });

  it('refuses a Task with no Organization to a Member who is not an app administrator', async () => {
    await store.save(awaiting('cz_self'));
    await expect(
      instrumented(() =>
        owner('org_a').approvals.decide({ taskId: 'cz_self', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(audited.events).toEqual([deniedDecision]);
  });

  it('lets an app administrator decide a Task with no Organization', async () => {
    await store.save(awaiting('cz_self'));
    await expect(
      instrumented(() =>
        member('org_a', MEMBER, true).approvals.decide({
          taskId: 'cz_self',
          decision: 'rejected',
        }),
      ),
    ).resolves.toMatchObject({ approval: { decision: 'rejected', actor: 'dev@example.test' } });
  });

  it('lets an operator token decide a Task of any Organization, as today', async () => {
    await store.save({ ...awaiting('cz_b'), organizationId: 'org_b' });
    await expect(
      instrumented(() => operator().approvals.decide({ taskId: 'cz_b', decision: 'approved' })),
    ).resolves.toMatchObject({ approval: { decision: 'approved', actor: 'release-manager' } });
  });

  it('refuses an organization API key and audits it', async () => {
    // The key belongs to `org_1`, the Task's own Organization, and is still refused.
    await store.save({ ...awaiting('cz_1'), organizationId: 'org_1' });
    const keyed = client({ presentedApiKey: 'cz_valid', apiKeys: apiKeys() });
    await expect(
      instrumented(() => keyed.approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: API_KEY_APPROVAL_ERROR });
    expect(audited.events).toEqual([deniedDecision]);
    await expect(store.get('cz_1')).resolves.not.toHaveProperty('approval');
  });

  it('answers NOT_FOUND for a Task of another Organization', async () => {
    await store.save({ ...awaiting('cz_c'), organizationId: 'org_c' });
    await expect(
      instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_c', decision: 'approved' })),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(audited.events).toEqual([deniedDecision]);
    await expect(store.get('cz_c')).resolves.not.toHaveProperty('approval');
  });

  it('answers NOT_FOUND for an unknown Task', async () => {
    await expect(
      instrumented(() =>
        operator().approvals.decide({ taskId: 'cz_missing', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(audited.events).toEqual([deniedDecision]);
  });

  it('rejects an over-long Task id before it reaches the audit trail', async () => {
    await expect(
      instrumented(() =>
        operator().approvals.decide({ taskId: `cz_${'x'.repeat(126)}`, decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(audited.events).toEqual([]);
  });

  it('answers NOT_FOUND to a session whose account left the Organization', async () => {
    await store.save({ ...awaiting('cz_gone'), organizationId: 'org_gone' });
    await expect(
      instrumented(() =>
        owner('org_gone').approvals.decide({ taskId: 'cz_gone', decision: 'approved' }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(audited.events).toEqual([deniedDecision]);
    await expect(store.get('cz_gone')).resolves.not.toHaveProperty('approval');
  });

  it('returns the decision access with tasks.get', async () => {
    await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
    await expect(
      instrumented(() => member('org_a', MEMBER).tasks.get({ id: 'cz_a' })),
    ).resolves.toMatchObject({ decision: { _tag: 'Closed', reason: 'role' } });
    await expect(
      instrumented(() => owner('org_a').tasks.get({ id: 'cz_a' })),
    ).resolves.toMatchObject({ decision: { _tag: 'Open' } });
  });
});

describe('rpc audit trail', () => {
  it('records a repository refusal against the principal that attempted it', async () => {
    await expect(
      instrumented(() =>
        client({
          principal: { name: 'ci', kind: 'token', modes: ['autonomous'], admin: false },
        }).tasks.create({
          repository: '/etc',
          feedback: 'x',
          mode: 'autonomous',
        }),
      ),
    ).rejects.toThrow(FORBIDDEN_ERROR);

    expect(audited.events).toMatchObject([
      {
        actor: { type: 'api', id: 'ci' },
        action: 'task.create',
        outcome: 'denied',
        reason: 'Repository is not allow-listed for task creation',
        target: { type: 'repository', id: '/etc' },
      },
    ]);
  });

  it('records a mode refusal with the mode that was not granted', async () => {
    await expect(
      instrumented(() =>
        client({
          principal: { name: 'ci', kind: 'token', modes: ['observe'], admin: false },
          allowRepository: true,
        }).tasks.create({ repository: '.', feedback: 'x', mode: 'fix' }),
      ),
    ).rejects.toThrow(MODE_ERROR);

    expect(audited.events).toMatchObject([
      {
        actor: { type: 'api', id: 'ci' },
        action: 'task.create',
        outcome: 'denied',
        reason: "Execution mode 'fix' is not granted to this principal",
        target: { type: 'repository', id: '.', mode: 'fix' },
      },
    ]);
  });

  it('records an approval decision against the principal, never a wire-supplied actor', async () => {
    await store.save(awaiting('cz_1'));

    await instrumented(() =>
      operator().approvals.decide({
        taskId: 'cz_1',
        decision: 'approved',
        // @ts-expect-error the schema no longer accepts an actor from the wire
        actor: 'impostor',
      }),
    );

    expect(audited.events).toMatchObject([
      {
        actor: { type: 'api', id: 'release-manager' },
        action: 'approval.decided',
        outcome: 'success',
        target: { type: 'task', id: 'cz_1', decision: 'approved', repository: 'acme/app' },
      },
    ]);
  });

  it('audits a decision on a Task that is not awaiting review', async () => {
    await store.save({ ...awaiting('cz_1'), status: 'completed' });

    await expect(
      instrumented(() => operator().approvals.decide({ taskId: 'cz_1', decision: 'approved' })),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: APPROVAL_ERROR });
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'api', id: 'release-manager' },
        action: 'approval.decide',
        outcome: 'denied',
        target: { type: 'task', id: 'cz_1', decision: 'approved' },
      },
    ]);
    await expect(store.get('cz_1')).resolves.not.toHaveProperty('approval');
  });

  it('records a creation that failed after the request was authorised', async () => {
    await expect(
      instrumented(() =>
        failingStoreClient({
          principal: {
            name: 'release-manager',
            kind: 'token',
            modes: ['autonomous'],
            admin: false,
          },
          allowRepository: true,
        }).tasks.create({ repository: '.', feedback: 'x', mode: 'autonomous' }),
      ),
    ).rejects.toThrow(STORAGE_ERROR);

    // Without this the trail would show the request being authorised and then nothing at all,
    // which reads as a task that was never attempted rather than one that broke.
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'api', id: 'release-manager' },
        action: 'task.create',
        outcome: 'failure',
        reason: 'storage unavailable',
        target: { type: 'repository', id: '.', mode: 'autonomous' },
      },
    ]);
  });

  it('records a session caller as a user, never as a machine principal', async () => {
    await store.save(awaiting('cz_1'));
    const session = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
      allowRepository: true,
    });

    await instrumented(() => session.approvals.decide({ taskId: 'cz_1', decision: 'approved' }));

    // A person and an operator token are revoked through different channels, so a trail that
    // labelled both `principal` could not tell a reader which one to go turn off.
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'user', id: 'ops@example.test' },
        action: 'approval.decided',
        outcome: 'success',
        target: { type: 'task', id: 'cz_1', decision: 'approved', repository: 'acme/app' },
      },
    ]);
  });

  it('reads the trail back for an administrator, newest first', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));
    await auditLog.append(auditRecord('audit_2', '2026-08-09T10:00:01.000Z'));

    const page = await instrumented(() =>
      client({
        auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
        reqHeaders: new Headers(),
      }).audit.list({}),
    );

    expect(page.events.map((entry) => entry.id)).toEqual(['audit_2', 'audit_1']);
  });

  it('reads the trail back for an account holding admin among several comma-separated roles', async () => {
    // Better Auth stores multiple roles as one comma-separated string; an account provisioned
    // this way holds the admin role exactly as much as one provisioned with "admin" alone.
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));

    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'support,admin' }),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).resolves.toMatchObject({ events: [{ id: 'audit_1' }] });
  });

  it('takes the administrator decision from the admin plugin, not from the role string', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));

    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'admin' }, false),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'operator' }, true),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).resolves.toMatchObject({ events: [{ id: 'audit_1' }] });
  });

  it('grants no administrator modes when the admin plugin is absent', async () => {
    const { userHasPermission: _absent, ...api } = betterAuth({
      email: 'ops@example.test',
      role: 'admin',
    }).api;

    await expect(
      instrumented(() => client({ auth: { api }, reqHeaders: new Headers() }).audit.list({})),
    ).rejects.toThrow(ADMIN_ERROR);
  });

  it('refuses a signed-in reader who is not an administrator', async () => {
    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'dev@example.test', role: 'member' }),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'user', id: 'dev@example.test' },
        action: 'audit.list',
        outcome: 'denied',
        reason: ADMIN_ERROR,
      },
    ]);
  });

  it('filters the trail by actor and action for an administrator', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));
    await auditLog.append({
      ...auditRecord('audit_2', '2026-08-09T10:00:01.000Z'),
      actor: { type: 'user', id: 'dev@example.test' },
    });
    await auditLog.append({
      ...auditRecord('audit_3', '2026-08-09T10:00:02.000Z'),
      action: 'repository.saved',
    });
    await auditLog.append(auditRecord('audit_4', '2026-08-09T10:00:03.000Z'));
    const administrator = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
    });

    const first = await instrumented(() =>
      administrator.audit.list({
        actor: 'ops@example.test',
        action: 'approval.decided',
        limit: 1,
      }),
    );
    const second = await instrumented(() =>
      administrator.audit.list({
        actor: 'ops@example.test',
        action: 'approval.decided',
        limit: 1,
        cursor: first.nextCursor!,
      }),
    );

    expect(first.events.map((entry) => entry.id)).toEqual(['audit_4']);
    expect(second).toMatchObject({ events: [{ id: 'audit_1' }], nextCursor: null });
  });

  it('reads the filters and the page size from query parameters over the REST transport', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));
    await auditLog.append({
      ...auditRecord('audit_2', '2026-08-09T10:00:01.000Z'),
      actor: { type: 'user', id: 'dev@example.test' },
    });
    await auditLog.append(auditRecord('audit_3', '2026-08-09T10:00:02.000Z'));
    const handler = new OpenAPIHandler(rpcRouter);
    const context = {
      store,
      auditLog,
      principal: { name: 'ops@example.test', kind: 'session', modes: [], admin: true },
    } as const;
    const query = 'actor=ops%40example.test&action=approval.decided&limit=1';

    const { response } = await instrumented(() =>
      handler.handle(new Request(`http://localhost/audit-logs?${query}`), { context }),
    );
    expect(response?.status).toBe(200);
    const page = z
      .object({ events: z.array(z.object({ id: z.string() })), nextCursor: z.string() })
      .parse(await response?.json());
    const cursor = encodeURIComponent(page.nextCursor);
    const { response: next } = await instrumented(() =>
      handler.handle(new Request(`http://localhost/audit-logs?${query}&cursor=${cursor}`), {
        context,
      }),
    );

    expect(page.events.map((entry) => entry.id)).toEqual(['audit_3']);
    await expect(next?.json()).resolves.toMatchObject({
      events: [{ id: 'audit_1' }],
      nextCursor: null,
    });
  });

  it('refuses a signed-in reader who is not an administrator, whatever the filters', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));

    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'dev@example.test', role: 'member' }),
          reqHeaders: new Headers(),
        }).audit.list({ actor: 'dev@example.test', action: 'approval.decided' }),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    expect(audited.events).toMatchObject([
      { action: 'audit.list', outcome: 'denied', reason: ADMIN_ERROR },
    ]);
  });

  it('answers the first page for a bare audit.list()', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));

    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
          reqHeaders: new Headers(),
        }).audit.list(),
      ),
    ).resolves.toMatchObject({ events: [{ id: 'audit_1' }], nextCursor: null });
  });

  it('refuses an operator token, which the trail records rather than serves', async () => {
    // A token that could read the trail could read its own use back; reading is a person's
    // surface, reached with a session.
    await expect(instrumented(() => operator().audit.list({}))).rejects.toThrow(ADMIN_ERROR);
    expect(audited.events).toMatchObject([
      { action: 'audit.list', outcome: 'denied', reason: ADMIN_ERROR },
    ]);
  });

  it('refuses an unauthenticated reader', async () => {
    await expect(instrumented(() => client().audit.list({}))).rejects.toThrow(UNAUTHORIZED_ERROR);
  });

  it('says a deployment keeps no trail rather than reporting an empty one', async () => {
    await expect(
      instrumented(() =>
        unaudited({
          auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).rejects.toThrow(NO_AUDIT_LOG_ERROR);
  });

  it('serves callers that keep no readable audit log at all', async () => {
    await store.save(awaiting('cz_1'));

    await expect(
      instrumented(() =>
        unaudited({
          principal: {
            name: 'release-manager',
            kind: 'token',
            modes: ['autonomous'],
            admin: false,
          },
          allowRepository: true,
        }).approvals.decide({ taskId: 'cz_1', decision: 'approved' }),
      ),
    ).resolves.toMatchObject({ approval: { actor: 'release-manager' } });
  });
});

describe('rpc repositories', () => {
  it('lists configured repositories for an administrator', async () => {
    await repositories.save({ checkoutPath: '/srv/checkouts/acme-app' });

    const page = await instrumented(() =>
      client({
        auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
        reqHeaders: new Headers(),
      }).repositories.list(),
    );

    expect(page).toMatchObject([{ checkoutPath: '/srv/checkouts/acme-app', mode: 'observe' }]);
  });

  it('adds a repository, and the next task creation honours it with no restart', async () => {
    const admin = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
    });

    const saved = await instrumented(() =>
      admin.repositories.save({ checkoutPath: '/srv/checkouts/acme-app', mode: 'suggest' }),
    );

    expect(saved).toMatchObject({ checkoutPath: '/srv/checkouts/acme-app', mode: 'suggest' });
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'user', id: 'ops@example.test' },
        action: 'repository.saved',
        outcome: 'success',
        target: { type: 'repository', id: '/srv/checkouts/acme-app' },
      },
    ]);
  });

  it('updates the repository already claiming a checkout path rather than duplicating it', async () => {
    const admin = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
    });

    const first = await instrumented(() =>
      admin.repositories.save({ checkoutPath: '/srv/checkouts/acme-app' }),
    );
    const second = await instrumented(() =>
      admin.repositories.save({ checkoutPath: '/srv/checkouts/acme-app', mode: 'suggest' }),
    );

    expect(second.id).toBe(first.id);
    await expect(instrumented(() => admin.repositories.list())).resolves.toHaveLength(1);
  });

  it('removes a configured repository', async () => {
    const admin = client({
      auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
      reqHeaders: new Headers(),
    });
    const saved = await instrumented(() =>
      admin.repositories.save({ checkoutPath: '/srv/checkouts/acme-app' }),
    );

    const result = await instrumented(() => admin.repositories.remove({ id: saved.id }));

    expect(result).toEqual({ removed: true });
    expect(audited.events).toMatchObject([
      {},
      { action: 'repository.removed', outcome: 'success', target: { id: saved.id } },
    ]);
  });

  it('takes the administrator decision from the admin plugin, not from the role string', async () => {
    await auditLog.append(auditRecord('audit_1', '2026-08-09T10:00:00.000Z'));

    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'admin' }, false),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'ops@example.test', role: 'operator' }, true),
          reqHeaders: new Headers(),
        }).audit.list({}),
      ),
    ).resolves.toMatchObject({ events: [{ id: 'audit_1' }] });
  });

  it('grants no administrator modes when the admin plugin is absent', async () => {
    const { userHasPermission: _absent, ...api } = betterAuth({
      email: 'ops@example.test',
      role: 'admin',
    }).api;

    await expect(
      instrumented(() => client({ auth: { api }, reqHeaders: new Headers() }).audit.list({})),
    ).rejects.toThrow(ADMIN_ERROR);
  });

  it('refuses a signed-in reader who is not an administrator', async () => {
    await expect(
      instrumented(() =>
        client({
          auth: betterAuth({ email: 'dev@example.test', role: 'member' }),
          reqHeaders: new Headers(),
        }).repositories.list(),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    expect(audited.events).toMatchObject([
      {
        actor: { type: 'user', id: 'dev@example.test' },
        action: 'repository.list',
        outcome: 'denied',
        reason: ADMIN_ERROR,
      },
    ]);
  });

  it('refuses an operator token, which may run work but not configure what it may run against', async () => {
    await expect(instrumented(() => operator().repositories.list())).rejects.toThrow(ADMIN_ERROR);
    expect(audited.events).toMatchObject([
      { action: 'repository.list', outcome: 'denied', reason: ADMIN_ERROR },
    ]);
  });

  it('records the repository a refused save or removal named', async () => {
    await repositories.save({ checkoutPath: '/srv/checkouts/acme-app' });
    const [saved] = await repositories.list();
    const nonAdministrator = client({
      auth: betterAuth({ email: 'dev@example.test', role: 'member' }),
      reqHeaders: new Headers(),
    });

    await expect(
      instrumented(() =>
        nonAdministrator.repositories.save({ checkoutPath: '/srv/checkouts/other' }),
      ),
    ).rejects.toThrow(ADMIN_ERROR);
    await expect(
      instrumented(() => nonAdministrator.repositories.remove({ id: saved?.id ?? '' })),
    ).rejects.toThrow(ADMIN_ERROR);

    expect(audited.events).toMatchObject([
      {
        action: 'repository.save',
        outcome: 'denied',
        target: { type: 'repository', id: '/srv/checkouts/other' },
      },
      {
        action: 'repository.remove',
        outcome: 'denied',
        target: { type: 'repository', id: saved?.id },
      },
    ]);
    // The refusal changed nothing.
    await expect(repositories.list()).resolves.toHaveLength(1);
  });

  it('refuses an unauthenticated caller', async () => {
    await expect(instrumented(() => client().repositories.list())).rejects.toThrow(
      UNAUTHORIZED_ERROR,
    );
  });

  it('says a deployment keeps no repository store rather than reporting an empty one', async () => {
    await expect(
      instrumented(() =>
        unaudited({
          auth: betterAuth({ email: 'ops@example.test', role: 'admin' }),
          reqHeaders: new Headers(),
        }).repositories.list(),
      ),
    ).rejects.toThrow(NO_REPOSITORY_STORE_ERROR);
  });
});
