import type {
  AuditEvent,
  AuditLogPage,
  DashboardOverview,
  InstallationView,
  SelectedRepositoryView,
  TaskDetail,
  TaskFileChange,
  VisibleRepository,
} from '@code-zero/api';
import type { CheckKind, Finding, RunMode, Verdict } from '@code-zero/shared';
import { RPCSerializer } from '@orpc/client';
import type { Page, Route } from '@playwright/test';

import type { DashboardCapabilities } from '../../../shared/types/capabilities.js';

/** `new` is an Organization with no Task, seen by a `member`. */
export type DashboardScenario = 'busy' | 'empty' | 'member' | 'new';

/** The Task the Dashboard lists first in the `busy` and `member` scenarios. */
export const BUSY_FIRST_ID = 'task-0001';

/** The Organization and the Member the Better Auth reads answer with. */
const ORGANIZATION = { id: 'org-acme', name: 'Acme', slug: 'acme', logo: null } as const;
const MEMBER_ID = 'member-e2e';

type DashboardTask = DashboardOverview['tasks'][number];
type Check = {
  readonly kind: CheckKind | null;
  readonly command: string;
  readonly exitCode: number;
};

/** What differs between Tasks; everything else is derived, so a Task stays one readable line. */
interface TaskSpec {
  readonly status: DashboardTask['status'];
  readonly repository: string;
  readonly mode?: RunMode;
  readonly subject?: 'pull-request' | 'issue';
  readonly verdict?: Verdict;
  readonly checks?: readonly Check[];
  readonly changes?: readonly TaskFileChange[];
  readonly approved?: 'approved' | 'rejected';
  /** A Task stored before plan 2A: no Mode, no subject, no locations, no Check kinds. */
  readonly legacy?: true;
}

const PASS_ALL: readonly Check[] = [
  { kind: 'lint', command: 'aube run lint', exitCode: 0 },
  { kind: 'typecheck', command: 'aube run typecheck', exitCode: 0 },
  { kind: 'test', command: 'aube test', exitCode: 0 },
];
const FAIL_TEST: readonly Check[] = [
  { kind: 'lint', command: 'aube run lint', exitCode: 0 },
  { kind: 'test', command: 'aube test', exitCode: 1 },
];

const FIX_RETRY: TaskFileChange[] = [
  {
    _tag: 'Modified',
    path: 'src/retry.ts',
    before: 'export const attempts = 1;\n',
    after: 'export const attempts = 3;\n',
  },
];
const FIX_AND_TEST: TaskFileChange[] = [
  ...FIX_RETRY,
  {
    _tag: 'Added',
    path: 'src/retry.test.ts',
    after: "import { attempts } from './retry';\nexpect(attempts).toBe(3);\n",
  },
];

/**
 * The 23 Tasks of the busy Dashboard, newest first.
 *
 * Task 1 is `inconclusive`: plan 2A stops such a Task at `needs-human` before any write, so it has
 * no Checks and no file changes. Tasks 1 to 3 wait for a decision (three `needs-human` without an
 * Approval). Task 23 is the legacy Task.
 */
const TASK_SPECS: readonly TaskSpec[] = [
  {
    status: 'needs-human',
    repository: 'acme/web',
    mode: 'observe',
    subject: 'pull-request',
    verdict: 'inconclusive',
  },
  {
    status: 'needs-human',
    repository: 'acme/api',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: FAIL_TEST,
    changes: FIX_AND_TEST,
  },
  {
    status: 'needs-human',
    repository: 'acme/billing',
    mode: 'suggest',
    subject: 'issue',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
  },
  { status: 'running', repository: 'acme/web', mode: 'fix', subject: 'pull-request' },
  { status: 'running', repository: 'northwind/docs', mode: 'autonomous', subject: 'issue' },
  { status: 'queued', repository: 'acme/api', mode: 'observe', subject: 'pull-request' },
  { status: 'queued', repository: 'northwind/site', mode: 'suggest', subject: 'pull-request' },
  {
    status: 'completed',
    repository: 'acme/web',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
    approved: 'approved',
  },
  {
    status: 'completed',
    repository: 'acme/api',
    mode: 'autonomous',
    subject: 'issue',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_AND_TEST,
  },
  {
    status: 'completed',
    repository: 'acme/billing',
    mode: 'observe',
    subject: 'pull-request',
    verdict: 'rejected',
  },
  {
    status: 'failed',
    repository: 'northwind/docs',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: FAIL_TEST,
  },
  {
    status: 'completed',
    repository: 'northwind/site',
    mode: 'suggest',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
    approved: 'rejected',
  },
  {
    status: 'completed',
    repository: 'acme/web',
    mode: 'observe',
    subject: 'pull-request',
    verdict: 'rejected',
  },
  {
    status: 'completed',
    repository: 'acme/api',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
    approved: 'approved',
  },
  { status: 'failed', repository: 'acme/billing', mode: 'autonomous', subject: 'issue' },
  {
    status: 'completed',
    repository: 'northwind/docs',
    mode: 'suggest',
    subject: 'issue',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
  },
  {
    status: 'completed',
    repository: 'acme/web',
    mode: 'observe',
    subject: 'pull-request',
    verdict: 'rejected',
  },
  {
    status: 'completed',
    repository: 'acme/api',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_AND_TEST,
  },
  {
    status: 'completed',
    repository: 'northwind/site',
    mode: 'autonomous',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
  },
  {
    status: 'failed',
    repository: 'acme/web',
    mode: 'fix',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: FAIL_TEST,
  },
  {
    status: 'completed',
    repository: 'acme/billing',
    mode: 'suggest',
    subject: 'pull-request',
    verdict: 'accepted',
    checks: PASS_ALL,
    changes: FIX_RETRY,
  },
  {
    status: 'completed',
    repository: 'acme/api',
    mode: 'observe',
    subject: 'issue',
    verdict: 'rejected',
  },
  {
    status: 'completed',
    repository: 'northwind/docs',
    verdict: 'accepted',
    checks: PASS_ALL,
    legacy: true,
  },
];

const MINUTE_MS = 60_000;

/** The Tasks as the API stores them; `scenarioDetail` widens them, `scenarioOverview` lists them. */
function buildTasks(now: Date): DashboardTask[] {
  return TASK_SPECS.map((spec, index) => buildTask(spec, index + 1, now));
}

function taskId(position: number): string {
  return `task-${String(position).padStart(4, '0')}`;
}

function buildTask(spec: TaskSpec, position: number, now: Date): DashboardTask {
  const id = taskId(position);
  const updatedAt = new Date(now.getTime() - position * 7 * MINUTE_MS);
  const createdAt = new Date(updatedAt.getTime() - 12 * MINUTE_MS);
  const iso = (offsetMinutes: number): string =>
    new Date(createdAt.getTime() + offsetMinutes * MINUTE_MS).toISOString();
  const [owner = 'acme', repo = 'web'] = spec.repository.split('/');
  const number = 100 + position;
  const finished =
    spec.status === 'completed' || spec.status === 'failed' || spec.status === 'needs-human';

  const events: DashboardTask['events'] = [
    { state: 'queued', message: 'Task queued', timestamp: iso(0) },
    ...(spec.status === 'queued'
      ? []
      : [{ state: 'discovering' as const, message: 'Reading the repository', timestamp: iso(2) }]),
    ...(finished
      ? [{ state: spec.status, message: terminalMessage(spec), timestamp: iso(12) }]
      : []),
  ];

  const findings = spec.verdict === undefined ? [] : [finding(id, spec)];
  const task: DashboardTask = {
    id,
    organizationId: ORGANIZATION.id,
    repository: spec.repository,
    status: spec.status,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    events,
    ...(spec.verdict === undefined || !finished
      ? {}
      : {
          result: {
            id,
            state: spec.status,
            verdict: spec.verdict,
            verified: spec.status === 'completed' && spec.checks !== undefined,
            findings,
            changeRisk: spec.changes === undefined ? null : 'behavioral',
            plan:
              spec.changes === undefined ? [] : ['Raise the retry limit', 'Cover it with a test'],
            acceptanceCriteria: [],
            checks: (spec.checks ?? []).map((check) => ({
              kind: spec.legacy === true ? null : check.kind,
              command: check.command,
              exitCode: check.exitCode,
              stdout: check.exitCode === 0 ? 'ok\n' : '',
              stderr: check.exitCode === 0 ? '' : '1 failed\n',
              durationMs: 4_200,
            })),
            changedFiles: (spec.changes ?? []).map((change) => change.path),
            attempts: 1,
            events: [],
            usage: {
              modelCalls: 2,
              inputTokens: 9_000 + position * 100,
              outputTokens: 1_200,
              totalTokens: 10_200 + position * 100,
              latencyMs: 8_000,
              costUsd: 0.12,
              models: { 'claude-sonnet-5-5': 2 },
            },
            runner: {
              kind: 'container',
              isolated: true,
              writable: spec.mode !== 'observe',
              network: 'restricted',
            },
            summary: summaryFor(spec),
          },
        }),
    ...(spec.approved === undefined
      ? {}
      : {
          approval: {
            decision: spec.approved,
            actor: 'Operator',
            comment: null,
            decidedAt: iso(14),
          },
        }),
    ...(spec.legacy === true || spec.mode === undefined ? {} : { mode: spec.mode }),
    ...(spec.legacy === true || spec.subject === undefined
      ? {}
      : {
          subject:
            spec.subject === 'pull-request'
              ? {
                  _tag: 'PullRequest' as const,
                  provider: 'github',
                  owner,
                  repo,
                  number,
                  details: {
                    title: `Handle retries in ${repo}`,
                    author: 'octo-dev',
                    url: `https://github.com/${owner}/${repo}/pull/${number}`,
                  },
                }
              : {
                  _tag: 'Issue' as const,
                  owner,
                  repo,
                  number,
                  title: `Flaky ${repo} job needs a retry`,
                  url: `https://github.com/${owner}/${repo}/issues/${number}`,
                },
        }),
  };
  // The counters in the overview read tokens off the result, so a task with no verdict has none.
  return task;
}

function terminalMessage(spec: TaskSpec): string {
  if (spec.status === 'needs-human') return 'Waiting for a human decision';
  if (spec.status === 'failed') return 'A Check failed';
  return 'Task completed';
}

function summaryFor(spec: TaskSpec): string {
  if (spec.verdict === 'inconclusive') return 'The evidence cannot confirm or reject the claim.';
  if (spec.verdict === 'rejected') return 'The claim is contradicted by the code.';
  return 'The retry limit is too low.';
}

function finding(id: string, spec: TaskSpec): Finding {
  const verdict = spec.verdict ?? 'accepted';
  return {
    id: `${id}-finding`,
    title: 'Retry limit is too low',
    explanation: 'A single attempt fails on a transient error.',
    severity: 'medium',
    confidence: 0.82,
    valid: verdict === 'accepted',
    evidence: ['src/retry.ts:1'],
    files: ['src/retry.ts'],
    // A rejected Finding keeps no location; a legacy Finding never had one.
    location:
      spec.legacy === true || verdict === 'rejected'
        ? null
        : { path: 'src/retry.ts', startLine: 1, endLine: 3 },
    verdict,
    rejectionReasons: verdict === 'accepted' ? [] : ['The cited code does not show the claim.'],
  };
}

/** Whether a scenario is an Organization with no data yet. */
function isEmpty(scenario: DashboardScenario): boolean {
  return scenario === 'empty' || scenario === 'new';
}

/** The Dashboard overview of a scenario, with its counters as the API derives them. */
function scenarioOverview(scenario: DashboardScenario, now: Date): DashboardOverview {
  if (isEmpty(scenario))
    return { tasks: [], active: 0, queued: 0, awaitingApproval: 0, totalTokens: 0, costUsd: 0 };
  const tasks = buildTasks(now);
  const count = (status: DashboardTask['status']): number =>
    tasks.filter((task) => task.status === status).length;
  return {
    tasks,
    active: count('running'),
    queued: count('queued'),
    awaitingApproval: tasks.filter(
      (task) => task.status === 'needs-human' && task.approval === undefined,
    ).length,
    totalTokens: tasks.reduce((sum, task) => sum + (task.result?.usage.totalTokens ?? 0), 0),
    costUsd: tasks.reduce((sum, task) => sum + (task.result?.usage.costUsd ?? 0), 0),
  };
}

/** The Tasks of the busy Dashboard as `tasks.list` answers them, newest first. */
export function seededTasks(now = new Date()): DashboardTask[] {
  return buildTasks(now).toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/**
 * The first page of `tasks.list`, newest first. It honours the `status` and `mode` filters, so a
 * filtered screenshot shows filtered rows; the other filters answer every Task.
 */
function scenarioPage(
  overview: DashboardOverview,
  input: unknown,
): { tasks: DashboardTask[]; nextCursor: null } {
  const filters = (typeof input === 'object' && input !== null ? input : {}) as {
    status?: readonly string[];
    mode?: readonly string[];
  };
  const tasks = overview.tasks
    .filter((task) => filters.status === undefined || filters.status.includes(task.status))
    .filter(
      (task) =>
        filters.mode === undefined || (task.mode !== undefined && filters.mode.includes(task.mode)),
    )
    .toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { tasks, nextCursor: null };
}

/**
 * The records of the Audit log, newest first: Member decisions, Task creations and one refused
 * delivery, from three actors and four actions.
 */
export function seededAuditEvents(now = new Date()): AuditEvent[] {
  const at = (minutes: number): string =>
    new Date(now.getTime() - minutes * MINUTE_MS).toISOString();
  const operator = {
    type: 'user',
    id: 'e2e-operator@example.test',
    email: 'e2e-operator@example.test',
  } as const;
  const ci = { type: 'api', id: 'ci-token' } as const;
  const webhook = { type: 'system', id: 'github-webhook' } as const;
  return [
    {
      id: 'audit-0001',
      occurredAt: at(3),
      actor: operator,
      action: 'approval.decided',
      outcome: 'success',
      target: { type: 'task', id: 'task-0008', decision: 'approved' },
    },
    {
      id: 'audit-0002',
      occurredAt: at(11),
      actor: ci,
      action: 'task.create',
      outcome: 'success',
      target: { type: 'task', id: 'task-0006', repository: 'acme/api', mode: 'observe' },
    },
    {
      id: 'audit-0003',
      occurredAt: at(19),
      actor: webhook,
      action: 'task.create',
      outcome: 'denied',
      reason: 'Repository is not allow-listed for task creation',
      target: { type: 'repository', id: 'acme/secret' },
    },
    {
      id: 'audit-0004',
      occurredAt: at(42),
      actor: operator,
      action: 'approval.decided',
      outcome: 'success',
      target: { type: 'task', id: 'task-0012', decision: 'rejected' },
    },
    {
      id: 'audit-0005',
      occurredAt: at(65),
      actor: ci,
      action: 'task.create',
      outcome: 'failure',
      target: { type: 'task', id: 'task-0015', repository: 'acme/web', mode: 'fix' },
    },
    {
      id: 'audit-0006',
      occurredAt: at(130),
      actor: operator,
      action: 'repository.mode.changed',
      outcome: 'success',
      target: { type: 'repository', id: 'acme/web', from: 'observe', to: 'suggest' },
    },
  ];
}

/**
 * The Installations of the busy Dashboard: one active, and one suspended, so a Repositories row
 * shows each state.
 */
function seededInstallations(): InstallationView[] {
  return [
    {
      id: 'inst-acme',
      provider: 'github',
      externalId: '100',
      accountLogin: 'acme',
      accountType: 'Organization',
      suspended: false,
    },
    {
      id: 'inst-northwind',
      provider: 'github',
      externalId: '200',
      accountLogin: 'northwind',
      accountType: 'Organization',
      suspended: true,
    },
  ];
}

function chosen(
  id: string,
  installationId: string,
  owner: string,
  name: string,
  mode: SelectedRepositoryView['mode'],
): SelectedRepositoryView {
  return { id, installationId, provider: 'github', owner, name, mode };
}

/** The repositories the Organization chose: the ones the seeded Tasks run on. */
function seededRepositories(): SelectedRepositoryView[] {
  return [
    chosen('repo-api', 'inst-acme', 'acme', 'api', 'observe'),
    chosen('repo-web', 'inst-acme', 'acme', 'web', 'suggest'),
    chosen('repo-billing', 'inst-acme', 'acme', 'billing', 'observe'),
    chosen('repo-docs', 'inst-northwind', 'northwind', 'docs', 'observe'),
  ];
}

function visible(externalId: string, name: string): VisibleRepository {
  return { externalId, owner: 'acme', name, private: false, archived: false };
}

/** What the active Installation can see: the chosen repositories and two more to choose. */
function seededVisibleRepositories(): VisibleRepository[] {
  return [
    visible('1', 'api'),
    visible('2', 'web'),
    visible('3', 'billing'),
    visible('4', 'site'),
    { ...visible('5', 'legacy'), private: true, archived: true },
  ];
}

/** What `organizationRepositories.select` stores: each ticked repository the Installation sees. */
function selected(input: unknown): SelectedRepositoryView[] {
  if (!isRecord(input) || typeof input.installationId !== 'string') return [];
  const { installationId, repositories } = input;
  if (!Array.isArray(repositories)) return [];
  return seededVisibleRepositories()
    .filter((repository) =>
      repositories.some(
        (ticked) => isRecord(ticked) && ticked.externalId === repository.externalId,
      ),
    )
    .map(({ externalId, owner, name }) =>
      chosen(`repo-${externalId}`, installationId, owner, name, 'observe'),
    );
}

/** `audit.list` as the server answers it: the filters are exact, and one page holds every record. */
function auditPage(scenario: DashboardScenario, input: unknown, now: Date): AuditLogPage {
  const { actor, action } = isRecord(input) ? input : {};
  const events = (isEmpty(scenario) ? [] : seededAuditEvents(now)).filter(
    (event) =>
      (typeof actor !== 'string' || event.actor.id === actor) &&
      (typeof action !== 'string' || event.action === action),
  );
  return { events, nextCursor: null };
}

/**
 * One Task as `tasks.get` answers it, or `undefined` for an id the scenario does not hold.
 *
 * Mirrors `toTaskDetail`: each Check carries its outcome (only exit code 0 passes), the lead
 * Finding is the one that carries the verdict, and a member who is not an owner or admin may not
 * decide.
 */
function scenarioDetail(
  scenario: DashboardScenario,
  id: string,
  now: Date,
): TaskDetail | undefined {
  const task = buildTasks(now).find((candidate) => candidate.id === id);
  if (isEmpty(scenario) || task === undefined) return undefined;
  const { result, ...summary } = task;
  const fileChanges = TASK_SPECS.at(Number(id.slice(-4)) - 1)?.changes ?? [];
  return {
    ...summary,
    ...(result === undefined
      ? {}
      : {
          result: {
            ...result,
            checks: result.checks.map((check) => ({
              ...check,
              outcome: check.exitCode === 0 ? ('pass' as const) : ('fail' as const),
            })),
          },
        }),
    primaryFindingId:
      result === undefined
        ? null
        : ((
            result.findings.find((candidate) => candidate.verdict === result.verdict) ??
            result.findings[0]
          )?.id ?? null),
    decision: decisionFor(scenario, task),
    fileChanges: [...fileChanges],
  };
}

function decisionFor(scenario: DashboardScenario, task: DashboardTask): TaskDetail['decision'] {
  if (scenario === 'member') return { _tag: 'Closed', reason: 'role' };
  if (task.approval !== undefined) return { _tag: 'Decided', approval: task.approval };
  if (task.status !== 'needs-human') return { _tag: 'Closed', reason: 'not-awaiting-review' };
  return { _tag: 'Open' };
}

/** What `/api/capabilities` answers: Organizations and the installation service are on. */
function capabilities(): DashboardCapabilities {
  return {
    signup: true,
    password: true,
    passwordReset: false,
    emailVerification: false,
    magicLink: false,
    passkey: false,
    twoFactor: false,
    twoFactorEmailOtp: false,
    social: { github: false, gitlab: false, google: false },
    organizations: true,
    organizationCreation: true,
    organizationInvitations: false,
    invitations: false,
    apiKeys: false,
    deviceAuthorization: false,
    sso: false,
    scim: false,
    infra: false,
    installations: true,
  };
}

const serializer = new RPCSerializer();
const RPC_PREFIX = /^\/rpc\//u;

function json(route: Route, body: unknown, status = 200): Promise<void> {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

/** The oRPC RPC wire body of a procedure output. */
function rpc(route: Route, output: unknown): Promise<void> {
  const body = serializer.serialize(output);
  // The serializer returns nothing for `undefined`; the client reads an empty body as `undefined`.
  return body === undefined
    ? route.fulfill({ status: 200, body: '' })
    : route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
}

export function rpcError(
  route: Route,
  code: string,
  status: number,
  message: string,
): Promise<void> {
  return json(
    route,
    { json: { defined: false, inferable: false, code, message, data: undefined } },
    status,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The input of an RPC call: the body is `{ json: input }`, or nothing for a bare call. */
function inputOf(route: Route): unknown {
  try {
    const body: unknown = route.request().postDataJSON();
    return isRecord(body) ? body.json : undefined;
  } catch {
    return undefined;
  }
}

/** The input of a `tasks.get` call: the RPC body is `{ json: { id } }`. */
function taskIdOf(route: Route): string | undefined {
  try {
    const body: unknown = route.request().postDataJSON();
    if (!isRecord(body) || !isRecord(body.json)) return undefined;
    return typeof body.json.id === 'string' ? body.json.id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Answers the Dashboard's data requests for one scenario, so a test or a screenshot needs no
 * database and no running control plane.
 *
 * - `/rpc/<procedure>`: the oRPC wire body. A procedure named in `answers` (dotted, like
 *   `installations.list`) answers its value, or the return value when it is a function of the
 *   call input; `tasks.list` answers the first page, filtered by `status` and `mode`; `dashboard.overview`, `tasks.get` and
 *   `audit.list` (which honours `actor` and `action`), `installations.*` and
 *   `organizationRepositories.*` (which change what `list` answers next) answer the scenario; the
 *   `member` scenario answers `FORBIDDEN` where the server needs a manager; any other procedure
 *   answers a `NOT_FOUND` error rather than reaching the real server.
 * - `/api/events`: one `data:` frame holding the same overview as `dashboard.overview`.
 * - `/api/capabilities` and the Better Auth Organization reads `useOrganizations` makes
 *   (`organization/list`, `set-active`, `list-members`, `get-active-member`). `others` adds Members
 *   beside the signed-in one.
 *
 * Call it after `mockAuthSession` and before the first `goto`.
 */
export async function seedDashboard(
  page: Page,
  scenario: DashboardScenario,
  answers: Readonly<Record<string, unknown>> = {},
  others: readonly { id: string; role: string; name: string; email: string }[] = [],
): Promise<void> {
  const now = new Date();
  const role = scenario === 'member' || scenario === 'new' ? 'member' : 'owner';
  const member = {
    id: MEMBER_ID,
    organizationId: ORGANIZATION.id,
    userId: 'user-e2e',
    role,
    createdAt: now.toISOString(),
    user: { name: 'Operator', email: 'e2e-operator@example.test' },
  };

  const members = [
    member,
    ...others.map(({ id, role: otherRole, name, email }) => ({
      ...member,
      id,
      userId: `user-${id}`,
      role: otherRole,
      user: { name, email },
    })),
  ];

  // The Organization's chosen repositories, which `setMode` and `remove` change like the server.
  let repositories = isEmpty(scenario) ? [] : seededRepositories();
  const manager = role !== 'member';

  await page.route('**/rpc/**', async (route) => {
    const procedure = new URL(route.request().url()).pathname
      .replace(RPC_PREFIX, '')
      .split('/')
      .join('.');
    if (procedure in answers) {
      const answer = answers[procedure];
      return rpc(route, typeof answer === 'function' ? answer(inputOf(route)) : answer);
    }
    if (procedure === 'dashboard.overview') return rpc(route, scenarioOverview(scenario, now));
    // The Audit log needs the app-wide admin role, which the Member of `member` does not hold.
    if (procedure === 'audit.list')
      return scenario === 'member'
        ? rpcError(route, 'FORBIDDEN', 403, 'The audit log requires the admin role')
        : rpc(route, auditPage(scenario, inputOf(route), now));
    if (procedure === 'tasks.list')
      return rpc(route, scenarioPage(scenarioOverview(scenario, now), inputOf(route)));
    if (procedure === 'tasks.get') {
      const id = taskIdOf(route);
      return rpc(route, id === undefined ? undefined : scenarioDetail(scenario, id, now));
    }
    if (procedure === 'installations.list')
      return rpc(route, isEmpty(scenario) ? [] : seededInstallations());
    if (procedure === 'organizationRepositories.list') return rpc(route, repositories);
    if (
      procedure.startsWith('installations.') ||
      procedure.startsWith('organizationRepositories.')
    ) {
      // Everything below needs the owner or admin role, as `manager()` decides it.
      if (!manager) return rpcError(route, 'FORBIDDEN', 403, 'Requires the owner or admin role');
      const input = inputOf(route);
      const id = isRecord(input) && typeof input.id === 'string' ? input.id : undefined;
      if (procedure === 'installations.repositories')
        return rpc(route, seededVisibleRepositories());
      if (procedure === 'organizationRepositories.select') {
        const added = selected(input);
        repositories = [...repositories, ...added];
        return rpc(route, added);
      }
      if (procedure === 'organizationRepositories.remove') {
        repositories = repositories.filter((repository) => repository.id !== id);
        return rpc(route, { removed: true });
      }
      if (procedure === 'organizationRepositories.setMode') {
        const mode = isRecord(input) && input.mode === 'suggest' ? 'suggest' : 'observe';
        repositories = repositories.map((repository) =>
          repository.id === id ? { ...repository, mode } : repository,
        );
        return rpc(
          route,
          repositories.find((repository) => repository.id === id),
        );
      }
    }
    return rpcError(route, 'NOT_FOUND', 404, `No seeded answer for ${procedure}`);
  });

  await page.route('**/api/events', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      headers: { 'cache-control': 'no-cache' },
      body: `data: ${JSON.stringify(scenarioOverview(scenario, now))}\n\n`,
    }),
  );

  await page.route('**/api/capabilities', (route) => json(route, capabilities()));

  await page.route('**/api/auth/organization/**', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').at(-1);
    switch (action) {
      case 'list':
        return json(route, [ORGANIZATION]);
      case 'set-active':
        return json(route, { ...ORGANIZATION, members: [member], invitations: [] });
      case 'list-members':
        return json(route, { members, total: members.length });
      case 'get-active-member':
        return json(route, member);
      default:
        // Anything else is not part of the seeded surface; the real server answers it.
        return route.fallback();
    }
  });
}
