# Dashboard Access and Task Data Implementation Plan (2A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scope every Task read to the active Organization, make an Approval final and role-gated,
record the data the Task page shows, and add the list filters and the Mode change the UI needs.

**Architecture:** Access decisions are pure functions in `packages/api` (`resolveTaskScope`,
`mayReadTask`, `decisionAccess`, `webhookOwner`). The router, the event stream and the webhook
route call them and audit every refusal. Task data grows in `packages/core/shared` contracts, is
produced by the agent loop and the runner, and is parsed once at the store boundary so stored Tasks
from before the change keep reading.

**Tech Stack:** TypeScript, oRPC, zod 4, Vitest, Drizzle on PGlite for tests, Nitro (Nuxt 4),
evlog audit, ViteHub KV.

**Spec:** `docs/plans/2026-12-03-dashboard-design.md`, build-order items 1 to 3: sections
"Access", "Task data" 1 to 6, "API changes" 1 to 5 and decision 11. Read it, `GLOSSARY.md`, and the
`code-zero-architecture`, `code-zero-safety`, `orpc-server` and `postgres-drizzle` skills in
`.agents/skills/` before any task.

## Global Constraints

- Three stacked pull requests: PR 1 `feat/dashboard-access` into `redesign`, PR 2
  `feat/dashboard-task-data` onto PR 1, PR 3 `feat/dashboard-api-filters` onto PR 2.
- Create each branch with `wt switch --create <branch> --base origin/<parent>`. Read its `path`
  from `wt list --format=json` (called `$WT` below) and run every command there.
- Use `aube` for installs, scripts and binaries (`aube exec <bin>`). Never `pnpm` or `npx`.
- TypeScript only. Functional: no new classes. A method added to an existing class is allowed.
- `_tag` discriminated unions for states. Expected domain failures are returned as values; the
  router maps them to `ORPCError`. Parse untrusted input once at the boundary.
- Spec, verbatim: "`packages/api` changes are allowed where this spec names them. Each one keeps
  the audit trail: a refusal is audited like a grant."
- Every refusal in a procedure calls `useLogger().audit.deny(reason, { actor, action, target })`
  before it throws.
- Spec, verbatim: "Stored Tasks from before this change keep working: missing fields read as
  absent". This is the only backward compatibility in the plan.
- `observe` never writes. Only `packages/core/runner` runs commands or reads the checkout.
- Names follow `GLOSSARY.md`: Task, Finding, Check, Approval, Mode, Organization, Member, Pull
  request, Installation. "run" is never a noun in a new name.
- Tests call an exported API and assert its result, throw or audit event. Failing test first.
- New symbols that another package uses are exported from that package's `src/index.ts`, so Knip
  sees them as public.
- Commits follow Conventional Commits, subject under 70 characters, imperative.
- Required checks before each pull request: `aube run check:repo`, `aube run lint:ci`,
  `aube run typecheck --concurrency=1`, `aube test`, `aube run build`. The machine has 3.8 GB of
  RAM. If the docs build runs out of memory, say so in the pull request and let CI verify it.
- 2A changes no page. The spec asks for before and after screenshots; for these pull requests the
  evidence is the test output and one snippet, per the `pr-evidence` skill.
- Owner rulings (2026-12-03 plan review), binding on every task:
  - An operator token is an app-administrator credential. It reads every Task, in every
    Organization and with no Organization, and it decides Approvals, as today. An organization
    API key stays refused on Task reads and on decisions.
  - A session reads the Tasks of its active Organization. A session of an app administrator also
    reads the Tasks with no Organization. A self-hosted Member who is not an app administrator
    sees no Task.
  - A Check kind is inferred from the script name of the command. Without a match it is absent
    (`kind: null`).
  - A Task created through the CLI (`tasks.create`) records its Mode only, no pull request.
  - A refused webhook delivery is written to the audit store directly, because the webhook route
    has no request logger.
- When a procedure's shape changes, update `README.md`, `docs/architecture.md` and
  `apps/docs/content/1.guide/10.api/*.md` in the same task.

## Review Focus

1. A session switches its active Organization, or signs out, while the event stream is open. The
   next push carries only the new Organization's Tasks; after sign-out the stream closes. Pinned in
   Task 3.
2. Two owners press Approve and Reject on one Task at the same moment. One Approval is recorded;
   the other call answers `CONFLICT` and is audited. Pinned in Task 4.
3. A session's `activeOrganizationId` names an Organization the account has left. It lists no
   Task, `tasks.get` answers absent, and a decision is refused. Pinned in Tasks 1 and 2.
4. A Task stored before PR 2 (one `finding`, no `mode`, no `subject`, no diff base) reads without
   a throw: one Finding, the Mode from its evidence, no pull request, no file changes. Pinned in
   Task 12.
5. A webhook delivery for a repository the Organization removed, or through a suspended
   Installation, creates no Task, answers `refused`, and leaves a denied audit record. Pinned in
   Task 5.

---

## Dependency on #91 (`fix/api-task-reads-require-session`)

#91, merged into `main`, moves `tasks.list`, `tasks.get` and `dashboard.overview` onto
`authenticated` and refuses organization API keys with "may not read tasks". Operator tokens keep
reading. #91 is commit `5d60532`; PR #92 brought it into `redesign` with merge commit `47ffaaa`.
PR 1 builds on that change, keeps its operator-token and API-key behaviour, and adds the session
scope. Task 2 replaces #91's `taskRead` gate with `readScope`.

## File Structure

| File                                                              | Responsibility                                            | PR   |
| ----------------------------------------------------------------- | --------------------------------------------------------- | ---- |
| `packages/api/src/task-access.ts`                                 | `TaskScope`, `resolveTaskScope`, `mayReadTask`            | 1    |
| `packages/api/src/approval-access.ts`                             | `decisionAccess`                                          | 1    |
| `packages/api/src/webhook-owner.ts`                               | `DeliveryLookup`, `webhookOwner`                          | 1    |
| `packages/api/src/dashboard.ts`, `types.ts`                       | `toDashboardTask`, `scopedOverview`, wire types           | 1–3  |
| `packages/api/src/orpc/router.ts`                                 | Scoped reads, decision, filters, `setMode`                | 1–3  |
| `packages/api/src/control-plane.ts`, `operations.ts`              | `claimApproval`, `decideApproval`, webhook owner          | 1–2  |
| `packages/api/src/stored-task.ts`                                 | `parseStoredTask`: the legacy read boundary               | 2    |
| `packages/api/src/file-changes.ts`                                | `taskFileChanges`                                         | 2    |
| `packages/api/src/task-query.ts`                                  | `taskListInput`, `pageTasks`                              | 3    |
| `packages/core/shared/src/types.ts`, `evidence.ts`                | Findings list, location, Check kind, base content         | 2    |
| `packages/core/config/src/checks.ts`, `settings.ts`               | `PlannedCheck`, `inferCheckKind`, `narrowerMode`          | 1–2  |
| `packages/core/models/src/index.ts`                               | Findings list schema and prompt                           | 2    |
| `packages/core/agent/src/agent.ts`, `validation.ts`               | Validate each Finding, record Check kind                  | 2    |
| `packages/core/runner/src/boundary.ts`                            | `readBase`                                                | 2    |
| `packages/source-control/src/providers/github.ts`, `contracts.ts` | `DeliveryScope`, pull request details                     | 1–2  |
| `packages/database/src/installations.ts`                          | `findDeliveryRepository`, `setOrganizationRepositoryMode` | 1, 3 |
| `apps/web/server/utils/memberships.ts`                            | `organizationMemberships`, `roleGrants`                   | 1    |
| `apps/web/server/utils/webhook-owners.ts`                         | The webhook owner lookup over Postgres                    | 1    |
| `apps/web/server/api/events.get.ts`, `utils/overview.ts`          | Per-stream scope                                          | 1    |

---

## Pull request 1: Access (`feat/dashboard-access`)

### Task 0: Branch and dependency check

- [ ] **Step 1: Enter the branch.** `wt switch feat/dashboard-access` (the branch exists), then
      read `$WT` from `wt list --format=json`.
- [ ] **Step 2: Confirm #91 is in the branch.**
      Run: `git merge-base --is-ancestor 5d60532 HEAD && echo present`.
      Expected: `present`. If it prints nothing, stop and ask the controller.
- [ ] **Step 3: Baseline.** `aube ci && aube test`. Expected: PASS. Record failures that exist
      before any change.

### Task 1: Task scope

**Files:**

- Create: `packages/api/src/task-access.ts`, `packages/api/src/task-access.test.ts`
- Modify: `packages/api/src/settings.ts` (`OrganizationMembership`), `packages/api/src/index.ts`
- Create: `apps/web/server/utils/memberships.ts`; Modify: `apps/web/server/utils/settings.ts`
- Test: `apps/web/test/unit/settings.test.ts`

**Interfaces:**

- Produces:

```ts
// packages/api/src/settings.ts
export interface OrganizationMembership {
  readonly role: string;
  readonly managesPolicy: boolean;
  /** The role grants `task: approve` in @code-zero/auth's statements. */
  readonly approvesTasks: boolean;
}
// packages/api/src/task-access.ts
export interface MembershipStore {
  membership(organizationId: string, userId: string): Promise<OrganizationMembership | null>;
}
export type TaskScope =
  | {
      readonly _tag: 'Member';
      readonly userId: string;
      readonly organizationId: string;
      readonly membership: OrganizationMembership;
      readonly administrator: boolean;
    }
  | { readonly _tag: 'Administrator'; readonly userId: string }
  | { readonly _tag: 'Operator'; readonly name: string } // operator token: every Task
  | { readonly _tag: 'Nobody'; readonly userId: string };
export type TaskScopeResult =
  | { readonly _tag: 'Scoped'; readonly scope: TaskScope }
  | { readonly _tag: 'Refused'; readonly reason: string };
export const TASK_READ_REFUSAL: string; // #91's message: 'An organization API key may not read tasks'
export function resolveTaskScope(
  principal: Principal,
  memberships: MembershipStore | undefined,
): Promise<TaskScopeResult>;
export function mayReadTask(scope: TaskScope, task: { readonly organizationId?: string }): boolean;
// apps/web/server/utils/memberships.ts
export function roleGrants(role: string, resource: string, action: string): boolean;
export function organizationMemberships(): MembershipStore;
```

- [ ] **Step 1: Write the failing tests** in `task-access.test.ts`:

```ts
it('scopes a session Member to the active Organization', async () => {
  const result = await resolveTaskScope(session('org_a'), memberships({ org_a: OWNER }));
  expect(result).toEqual({ _tag: 'Scoped', scope: { _tag: 'Member', userId: 'usr_1',
    organizationId: 'org_a', membership: OWNER, administrator: false } });
});
it('scopes a session to Nobody when the account left the active Organization', async () => {
  expect(await resolveTaskScope(session('org_gone'), memberships({})))
    .toEqual({ _tag: 'Scoped', scope: { _tag: 'Nobody', userId: 'usr_1' } });
});
it('scopes an app administrator without a valid Organization to Administrator', ...);
it('fails closed to Nobody for a non-administrator when no membership store is configured', ...);
it('scopes an app administrator to Administrator when no membership store is configured', ...);
it('scopes an operator token to every Task', async () => {
  expect(await resolveTaskScope(principalOf('token'), memberships({})))
    .toEqual({ _tag: 'Scoped', scope: { _tag: 'Operator', name: 'release-manager' } });
});
it('refuses an organization API key', async () => {
  expect(await resolveTaskScope(principalOf('apiKey'), memberships({})))
    .toEqual({ _tag: 'Refused', reason: TASK_READ_REFUSAL });
});
it('lets an operator read Tasks of every Organization and with none', () => {
  expect(mayReadTask({ _tag: 'Operator', name: 'ops' }, { organizationId: 'org_b' })).toBe(true);
  expect(mayReadTask({ _tag: 'Operator', name: 'ops' }, {})).toBe(true);
});
it('lets a Member read only Tasks of the active Organization', () => {
  expect(mayReadTask(member('org_a'), { organizationId: 'org_a' })).toBe(true);
  expect(mayReadTask(member('org_a'), { organizationId: 'org_b' })).toBe(false);
  expect(mayReadTask(member('org_a'), {})).toBe(false);
});
it('lets an administrator read Tasks with no Organization', () => {
  expect(mayReadTask({ _tag: 'Administrator', userId: 'u' }, {})).toBe(true);
  expect(mayReadTask({ _tag: 'Administrator', userId: 'u' }, { organizationId: 'org_a' })).toBe(false);
  expect(mayReadTask(member('org_a', { administrator: true }), {})).toBe(true);
});
it('lets Nobody read no Task', ...);
```

In `apps/web/test/unit/settings.test.ts`: `roleGrants('member', 'task', 'approve')` is false;
`roleGrants('admin', 'task', 'approve')` and `roleGrants('member,owner', 'task', 'approve')` are
true; `roleGrants('unknown', 'policy', 'write')` is false.

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/task-access.test.ts)` and
      `(cd apps/web && aube exec nuxt prepare && aube exec vitest run --project unit test/unit/settings.test.ts)`.
      Expected: FAIL, module and export not found.
- [ ] **Step 3: Implement.** `kind: 'token'` maps to `Operator`, `kind: 'apiKey'` to `Refused`.
      For a session, `resolveTaskScope` reads `principal.account` and calls
      `memberships.membership(activeOrganizationId, userId)` only when both exist. `roleGrants`
      generalises `managesOrganizationPolicy` over `organizationRoles` statements;
      `managesOrganizationPolicy(role)` becomes `roleGrants(role, 'policy', 'write')`.
      `organizationMemberships()` is the `membership` of `postgresOrganizationSettings`, moved, and
      it sets `approvesTasks: roleGrants(role, 'task', 'approve')`. Add `approvesTasks` to the
      membership doubles in `orpc/settings.test.ts` and `orpc/installations.test.ts`.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): resolve the Task scope of a session`

### Task 2: Scoped Task reads

**Files:**

- Modify: `packages/api/src/orpc/router.ts`, `packages/api/src/dashboard.ts`,
  `packages/api/src/types.ts`, `packages/api/src/index.ts` (drop `dashboardOverview`)
- Modify: `apps/web/server/routes/rpc/[...].ts` (pass `memberships: organizationMemberships()`)
- Modify: `apps/web/server/utils/overview.ts` (calls `scopedOverview` until Task 3 replaces it)
- Modify: `README.md`, `docs/architecture.md`, `apps/docs/content/1.guide/10.api/{1.overview,3.use-from-client,4.protect-endpoints}.md`
- Test: `packages/api/src/orpc/router.test.ts`, `packages/api/src/dashboard.test.ts`

**Interfaces:**

- Consumes: `resolveTaskScope`, `mayReadTask`, `MembershipStore` (Task 1).
- Produces:

```ts
// RpcContext gains
memberships?: MembershipStore;
// packages/api/src/types.ts
export interface DashboardTask { /* unchanged fields */ organizationId?: string } // moved up from StoredTask
export type TaskDetail = DashboardTask; // becomes an interface in Task 4, grows in Task 11
// packages/api/src/dashboard.ts
export function toDashboardTask(task: StoredTask): DashboardTask; // drops evidence and changedFileSnapshot
export function scopedOverview(scope: TaskScope, tasks: readonly StoredTask[]): DashboardOverview;
// dashboardOverview is deleted: scopedOverview is the only overview, so no unscoped path remains
// procedures
tasks.list(): { tasks: DashboardTask[] }
tasks.get({ id }): TaskDetail | undefined
dashboard.overview(): DashboardOverview
```

- [ ] **Step 1: Write the failing tests** in `router.test.ts`. Add a `memberships` option to
      `client()` and a `session(activeOrganizationId)` helper whose `getSession` returns
      `{ session: { id, activeOrganizationId }, user }`. Keep #91's operator-token read test and
      its API-key refusal tests.

```ts
it('lists only the Tasks of the active Organization', async () => {
  await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
  await store.save({ ...awaiting('cz_b'), organizationId: 'org_b' });
  await store.save(awaiting('cz_self'));
  const { tasks } = await instrumented(() => member('org_a').tasks.list());
  expect(tasks.map((task) => task.id)).toEqual(['cz_a']);
});
it('answers absent for a Task of another Organization and audits the refusal', async () => {
  await store.save({ ...awaiting('cz_b'), organizationId: 'org_b' });
  await expect(instrumented(() => member('org_a').tasks.get({ id: 'cz_b' }))).resolves.toBeUndefined();
  expect(audited.events).toMatchObject([{ action: 'task.get', outcome: 'denied',
    target: { type: 'task', id: 'cz_b' } }]);
});
it('lists nothing for a session whose account left the active Organization', ...);
it('lets an operator token list the Tasks of every Organization and with none', async () => {
  // org_a, org_b and no-Organization Tasks stored
  const { tasks } = await instrumented(() => operator().tasks.list());
  expect(tasks.map((task) => task.id).toSorted()).toEqual(['cz_a', 'cz_b', 'cz_self']);
});
it('lets an app administrator session see Tasks with no Organization', ...); // org_a + cz_self
it('counts only visible Tasks in the overview', async () => {
  // org_a: one needs-human; org_b: one running
  await expect(member('org_a').dashboard.overview()).resolves.toMatchObject({
    tasks: [{ id: 'cz_a' }], active: 0, awaitingApproval: 1 });
});
it('never sends evidence or the changed-file snapshot', async () => {
  // a stored Task with evidence and changedFileSnapshot
  const { tasks } = await member('org_a').tasks.list();
  expect(tasks[0]).not.toHaveProperty('evidence');
  expect(tasks[0]).not.toHaveProperty('changedFileSnapshot');
});
```

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/orpc/router.test.ts)`.
      Expected: FAIL on the new cases.
- [ ] **Step 3: Implement.** Add `readScope(context, action, target)` in `router.ts`: it calls
      `resolveTaskScope`, and on `Refused` audits a deny and throws `FORBIDDEN`. Delete #91's
      `taskRead` and `API_KEY_READ_REFUSAL`: `readScope` is the only read gate and
      `TASK_READ_REFUSAL` the only constant, with #91's text and audit actions (`task.list`,
      `task.get`, `dashboard.read`). #91's API-key tests stay and pass unchanged. Rewrite the test
      at `router.test.ts:270` ("aggregates the dashboard overview for a dashboard session"): a
      session without an active Organization now sees no Task. `tasks.get` audits a
      deny with action `task.get` when the Task exists but `mayReadTask` is false, then returns
      `undefined`, the same answer as an unknown id. Update the docs: reads require an
      authenticated principal; an operator token reads every Task; a session reads the active
      Organization's Tasks, and an app administrator's session also reads Tasks with no
      Organization; an organization API key is refused.
- [ ] **Step 4: Run them.** Same command, then `aube run test --filter=@code-zero/api`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): scope Task reads to the active Organization`

### Task 3: Scoped event stream

**Files:**

- Modify: `apps/web/server/utils/overview.ts`, `apps/web/server/api/events.get.ts`
- Test: `apps/web/test/unit/overview.test.ts`, `apps/web/test/unit/events.test.ts`

**Interfaces:**

- Consumes: `scopedOverview`, `resolveTaskScope`, `betterAuthPrincipal` (`@code-zero/api`).
- Produces:

```ts
// overview.ts: the broadcaster shares one store read and hands each stream the raw Tasks
export interface TaskBroadcaster {
  currentTasks(): Promise<StoredTask[]>;
  subscribeTasks(listener: (tasks: StoredTask[]) => void): () => void;
}
export function createTaskBroadcaster(
  store: OverviewSource,
  changes: ChangeSignal,
  changedEvent: string,
): TaskBroadcaster;
/** One stream's next message, or `close` when its session no longer resolves to a scope. */
export function streamMessage(
  tasks: readonly StoredTask[],
  scope: TaskScopeResult | undefined,
): { readonly _tag: 'Push'; readonly overview: DashboardOverview } | { readonly _tag: 'Close' };
```

- [ ] **Step 1: Write the failing tests** in `overview.test.ts`: keep the existing debounce and
      single-read tests against `createTaskBroadcaster`, and add:

```ts
it('pushes only the scope’s Tasks', () => {
  const message = streamMessage([taskOf('org_a'), taskOf('org_b')], scoped(member('org_a')));
  expect(message).toMatchObject({
    _tag: 'Push',
    overview: { tasks: [{ organizationId: 'org_a' }] },
  });
});
it('closes the stream when the session is gone', () => {
  expect(streamMessage([taskOf('org_a')], undefined)).toEqual({ _tag: 'Close' });
});
```

In `events.test.ts`, with its existing stub pattern for the route: the initial push carries only
the active Organization's Tasks (the initial snapshot is a second leak path); a second broadcast
after the session's active Organization changes carries the new Organization's Tasks; a
broadcast after the session is gone closes the stream. Update #91's cases that expect the
unscoped overview.

- [ ] **Step 2: Run them.** `(cd apps/web && aube exec vitest run --project unit test/unit/overview.test.ts test/unit/events.test.ts)`.
      Expected: FAIL.
- [ ] **Step 3: Implement.** `events.get.ts` keeps the request headers from connect. On the
      initial push and on every broadcast it resolves the scope again (`betterAuthPrincipal` with `serverAuth(event)` and the
      headers, then `resolveTaskScope` with `organizationMemberships()`), and pushes or closes from
      `streamMessage`. An undefined principal maps to `undefined`. A `Refused` result also closes
      the stream.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): scope the event stream to the active Organization`

### Task 4: A final Approval for owners and admins

**Files:**

- Create: `packages/api/src/approval-access.ts`, `packages/api/src/approval-access.test.ts`
- Modify: `packages/api/src/control-plane.ts`, `packages/api/src/operations.ts`,
  `packages/api/src/orpc/router.ts`, `packages/api/src/types.ts`, `packages/api/src/index.ts`
- Modify: `apps/web/server/utils/store.ts` (`observeWrites` forwards `claimApproval` and
  `releaseApproval`)
- Modify: `apps/docs/content/1.guide/10.api/4.protect-endpoints.md`, `docs/architecture.md`,
  `GLOSSARY.md` (Approval row: "Task 1:N Approval" becomes "Task 1:1 Approval", decision 11)
- Test: `packages/api/src/orpc/router.test.ts`, `packages/api/src/control-plane.test.ts`,
  `apps/web/test/unit/store.test.ts`, `packages/api/src/operations.test.ts`

**Interfaces:**

- Consumes: `TaskScope` (Task 1), `TaskDetail` (Task 2).
- Produces:

```ts
// approval-access.ts
export type DecisionRefusal = 'not-awaiting-review' | 'role' | 'administrators-only';
export type DecisionAccess =
  | { readonly _tag: 'Open' }
  | { readonly _tag: 'Decided'; readonly approval: TaskApproval }
  | { readonly _tag: 'Closed'; readonly reason: DecisionRefusal };
export function decisionAccess(
  scope: TaskScope,
  task: Pick<StoredTask, 'status' | 'approval' | 'organizationId'>,
): DecisionAccess;
// control-plane.ts
export interface TaskStore {
  /* … */ claimApproval(taskId: string): Promise<boolean>;
  /** Drops an unfinished claim, so a failed write does not leave the Task undecidable. */
  releaseApproval(taskId: string): Promise<void>;
}
export function claimOnce(storage: KeyValueStorage, key: string, marker: unknown): Promise<boolean>;
// operations.ts
export type ApprovalOutcome =
  | { readonly _tag: 'Recorded'; readonly task: StoredTask }
  | { readonly _tag: 'AlreadyDecided' }
  | { readonly _tag: 'NotAwaitingReview' }
  | { readonly _tag: 'UnknownTask' };
export function decideApproval(
  taskId: string,
  decision: ApprovalDecision,
  actor: string,
  comment: string | undefined,
  store?: TaskStore,
): Promise<ApprovalOutcome>;
// types.ts
export interface TaskDetail extends DashboardTask {
  decision: DecisionAccess;
}
// approvals.decide returns DashboardTask; errors: FORBIDDEN (role, refused principal),
// NOT_FOUND (unknown or not visible), PRECONDITION_FAILED (not needs-human), CONFLICT (decided)
```

- [ ] **Step 1: Write the failing tests.** `approval-access.test.ts`:

| Scope                                | Task                             | `decisionAccess` result                             |
| ------------------------------------ | -------------------------------- | --------------------------------------------------- |
| Member of `org_a`, `approvesTasks`   | `needs-human`, `org_a`           | `{ _tag: 'Open' }`                                  |
| Member of `org_a`, role `member`     | `needs-human`, `org_a`           | `{ _tag: 'Closed', reason: 'role' }`                |
| Member of `org_a`, `approvesTasks`   | `needs-human`, `org_a`, approval | `{ _tag: 'Decided', approval }`                     |
| Member of `org_a`, `approvesTasks`   | `running`, `org_a`               | `{ _tag: 'Closed', reason: 'not-awaiting-review' }` |
| Member of `org_a`, not administrator | `needs-human`, no Organization   | `{ _tag: 'Closed', reason: 'administrators-only' }` |
| `Administrator`                      | `needs-human`, no Organization   | `{ _tag: 'Open' }`                                  |
| `Operator`                           | `needs-human`, `org_b`           | `{ _tag: 'Open' }`                                  |
| `Operator`                           | `needs-human`, no Organization   | `{ _tag: 'Open' }`                                  |

One `it.each` row per line of the table.

`router.test.ts`:

```ts
it('refuses a second decision and audits it', async () => {
  await store.save({ ...awaiting('cz_a'), organizationId: 'org_a' });
  await instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' }));
  await expect(instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'rejected' })))
    .rejects.toThrow(/approval is final/i);
  expect((await store.get('cz_a'))?.approval?.decision).toBe('approved');
  expect(audited.events.at(-1)).toMatchObject({ action: 'approval.decide', outcome: 'denied' });
});
it('records one Approval when two decisions race', async () => {
  const results = await Promise.allSettled([
    instrumented(() => owner('org_a').approvals.decide({ taskId: 'cz_a', decision: 'approved' })),
    instrumented(() => admin('org_a').approvals.decide({ taskId: 'cz_a', decision: 'rejected' })),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const [lost] = results.filter((r) => r.status === 'rejected');
  expect(lost?.reason).toMatchObject({ code: 'CONFLICT' });
  expect(audited.events).toContainEqual(
    expect.objectContaining({ action: 'approval.decide', outcome: 'denied' }));
});
it('releases the claim when the Approval cannot be written', ...); // save throws once, retry succeeds
it('audits a decision on a Task that is not awaiting review', ...); // replaces router.test.ts:618
it('refuses a member role and audits it', ...);             // rejects /owner or admin/i
it('lets an operator token decide a Task of any Organization, as today', ...);
it('refuses an organization API key and audits it', ...);    // existing refusal stays
it('answers NOT_FOUND for a Task of another Organization', ...);
it('answers NOT_FOUND to a session whose account left the Organization', ...);
it('returns the decision access with tasks.get', async () => {
  await expect(member('org_a', MEMBER).tasks.get({ id: 'cz_a' }))
    .resolves.toMatchObject({ decision: { _tag: 'Closed', reason: 'role' } });
});
```

`control-plane.test.ts`: `claimApproval` answers `true` once and `false` after, for
`MemoryTaskStore` and for `PersistentTaskStore` over a storage double with and without
`setItemIfAbsent`; after `releaseApproval` a new claim answers `true`. `store.test.ts`:
`observeWrites(store, notify).claimApproval` and `.releaseApproval` reach the inner store.
Update `operations.test.ts:135-159` to the `ApprovalOutcome` shape.

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/approval-access.test.ts src/orpc/router.test.ts src/control-plane.test.ts)`.
      Expected: FAIL.
- [ ] **Step 3: Implement.** Extract the splitter in `PersistentDeliveryClaimStore.claim` into
      `claimOnce`, and keep the delivery store on it. `PersistentTaskStore.claimApproval` claims
      `approvals:<taskId>`. `decideApproval` claims before it writes and returns a value; it never
      throws for the four outcomes. If `save` throws after the claim, it calls `releaseApproval`
      and rethrows. The splitter stays. The router order is: API key refusal, `readScope`, visibility,
      `decisionAccess`, `decideApproval`. For an `Operator` scope, `decisionAccess` checks only the
      approval and the status. Messages: `role` → "Deciding requires the owner or admin
      role in the Task's Organization"; `administrators-only` → "Only app administrators decide a
      Task with no Organization"; `Decided` and `AlreadyDecided` → "An Approval is final; this Task
      already has one". Each refusal is audited under `approval.decide`.
- [ ] **Step 4: Run them.** Same command, then `aube run test --filter=@code-zero/web`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): make an Approval final and gate it on the Member role`

### Task 5: The webhook records the Organization

**Files:**

- Create: `packages/api/src/webhook-owner.ts`, `packages/api/src/webhook-owner.test.ts`
- Modify: `packages/api/src/operations.ts`, `packages/api/src/audit.ts`,
  `packages/api/src/index.ts`, `packages/core/config/src/settings.ts`, `packages/core/config/src/index.ts`
- Modify: `packages/source-control/src/contracts.ts`, `packages/source-control/src/index.ts`
  (`DeliveryScope` lives there; `api` imports it, because `source-control` cannot import `api`)
- Test: `packages/api/src/operations.test.ts`, `packages/core/config/src/settings.test.ts`

**Interfaces:**

- Produces:

```ts
// config/settings.ts: observe < suggest < fix < autonomous
export function narrowerMode(left: RunMode, right: RunMode): RunMode;
// source-control/contracts.ts
export interface DeliveryScope { readonly provider: string; readonly installationId: string; readonly repositoryId: string }
// webhook-owner.ts (imports DeliveryScope from @code-zero/source-control)
export type DeliveryLookup =
  | { readonly _tag: 'Unattached' }
  | { readonly _tag: 'Suspended'; readonly organizationId: string }
  | { readonly _tag: 'NotChosen'; readonly organizationId: string }
  | { readonly _tag: 'Chosen'; readonly organizationId: string; readonly mode: RepositoryMode; readonly limits: unknown };
export type WebhookOwner =
  | { readonly _tag: 'Deployment' }
  | { readonly _tag: 'Organization'; readonly organizationId: string; readonly mode: RepositoryMode; readonly limits: OrganizationLimits }
  | { readonly _tag: 'Refused'; readonly reason: string };
export function webhookOwner(edition: Edition, scope: DeliveryScope | null, lookup: DeliveryLookup | null): WebhookOwner;
// operations.ts
WebhookOptions.owners?: { edition: Edition; lookup: (scope: DeliveryScope) => Promise<DeliveryLookup>;
  scope: (payload: unknown) => DeliveryScope | null };
WebhookOutcome |= { status: 'refused'; reason: string; repository: string };
// audit.ts
export function webhookRefusalEvent(outcome: { reason: string; repository: string }, at: string, id: string): AuditEvent;
```

- [ ] **Step 1: Write the failing tests.** `webhook-owner.test.ts`:

```ts
it('keeps self-hosted deliveries with no attached Installation as deployment work', () => {
  expect(webhookOwner('self-hosted', null, null)).toEqual({ _tag: 'Deployment' });
  expect(webhookOwner('self-hosted', SCOPE, { _tag: 'Unattached' })).toEqual({ _tag: 'Deployment' });
});
it('keeps every self-hosted delivery as deployment work, whatever the lookup says', () => {
  expect(webhookOwner('self-hosted', SCOPE, CHOSEN)).toEqual({ _tag: 'Deployment' });
  expect(webhookOwner('self-hosted', SCOPE, { _tag: 'NotChosen', organizationId: 'org_a' })).toEqual({ _tag: 'Deployment' });
});
it('refuses an unattached Installation on the managed cloud', () => {
  expect(webhookOwner('cloud', SCOPE, { _tag: 'Unattached' })).toMatchObject({ _tag: 'Refused' });
  expect(webhookOwner('cloud', null, null)).toMatchObject({ _tag: 'Refused' });
});
it('refuses a repository the Organization did not choose', ...);   // NotChosen → Refused
it('refuses a suspended Installation', ...);                       // Suspended → Refused
it('assigns a chosen repository to its Organization', () => {
  expect(webhookOwner('cloud', SCOPE, { _tag: 'Chosen', organizationId: 'org_a', mode: 'suggest', limits: null }))
    .toMatchObject({ _tag: 'Organization', organizationId: 'org_a', mode: 'suggest' });
});
it('refuses an Organization whose stored limits do not parse', ...);
```

`operations.test.ts` (signed delivery, fake runner, injected `owners`):

```ts
it('records the Organization and narrows the Mode to the repository’s', async () => {
  const outcome = await ingestWebhook(proactiveDelivery(), { ...options, owners: chosen('org_a', 'observe') });
  const [task] = await store.list();
  expect(outcome.status).toBe('accepted');
  expect(task?.organizationId).toBe('org_a');
  expect(task?.evidence?.mode).toBe('observe');
});
it('creates no Task for a repository the Organization removed', async () => {
  const outcome = await ingestWebhook(proactiveDelivery(), { ...options, owners: lookupOf({ _tag: 'NotChosen', organizationId: 'org_a' }) });
  expect(outcome).toMatchObject({ status: 'refused' });
  expect(await store.list()).toEqual([]);
});
it('applies the same owner to an issue delivery', ...);
it('ignores a delivery that is not actionable, with no owner lookup and no audit', ...); // `ping`
it('builds the denied audit record of a refused delivery', () => {
  expect(webhookRefusalEvent({ reason: 'not chosen', repository: 'acme/app' }, T, 'audit_1'))
    .toMatchObject({ id: 'audit_1', occurredAt: T, actor: { type: 'system', id: 'github-webhook' },
      action: 'task.create', outcome: 'denied', target: { type: 'repository', id: 'acme/app' } });
});
```

`settings.test.ts`: `narrowerMode('suggest', 'observe')` is `observe`;
`narrowerMode('fix', 'suggest')` is `suggest`.

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/webhook-owner.test.ts src/operations.test.ts)`
      and `(cd packages/core/config && aube exec vitest run src/settings.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `ingestWebhook`, resolve the owner once the delivery has parsed into
      an actionable review event or issue Task, and before any claim. A delivery that is not
      actionable stays `ignored`, with no lookup and no audit. On `self-hosted` the owner is always
      `Deployment`. `Refused` returns
      `{ status: 'refused', reason, repository }` before any claim. `Organization` runs with
      `policy: { ...options.policy, organization: { id, limits } }` and the Mode
      `narrowerMode(<today's choice>, owner.mode)`. `refused` is never recorded as a claim outcome,
      so `isRecordedWebhookOutcome` does not accept it.
      `webhookRefusalEvent` uses actor `{ type: 'system', id: 'github-webhook' }`, action
      `task.create`, outcome `denied`, target `{ type: 'repository', id: repository }`. The webhook
      route has no request logger, so it appends this event to the audit store directly (Task 6).
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): resolve the Organization of a webhook delivery`

### Task 6: Webhook adapters

**Files:**

- Modify: `packages/source-control/src/providers/github.ts`, `packages/source-control/src/index.ts`
- Modify: `packages/database/src/installations.ts`, `packages/database/src/index.ts`
- Create: `apps/web/server/utils/webhook-owners.ts`
- Modify: `apps/web/server/routes/webhooks/github.post.ts`, `apps/web/server/utils/openapi.ts`
  (add `refused` to the webhook response `status` enum at line 61)
- Test: `packages/source-control/src/providers/github.test.ts`, `packages/database/src/installations.test.ts`,
  a webhook route test in `apps/web/test/unit/` in the `events.test.ts` stub style

**Interfaces:**

- Consumes: `DeliveryScope`, `DeliveryLookup`, `WebhookOptions.owners`, `webhookRefusalEvent` (Task 5).
- Produces:

```ts
// source-control github.ts: payload.installation.id and payload.repository.id, as decimal strings
export function githubDeliveryScope(payload: unknown): DeliveryScope | null;
// database installations.ts
export type DeliveryRepositoryLookup =
  | { readonly _tag: 'Unattached' }
  | { readonly _tag: 'Suspended'; readonly organizationId: string }
  | { readonly _tag: 'NotChosen'; readonly organizationId: string }
  | {
      readonly _tag: 'Chosen';
      readonly organizationId: string;
      readonly repository: OrganizationRepositoryRecord;
    };
export function findDeliveryRepository(
  database: InstallationDatabase,
  input: { provider: string; installationExternalId: string; repositoryExternalId: string },
): Promise<DeliveryRepositoryLookup>;
// apps/web
export function webhookOwners(): Promise<NonNullable<WebhookOptions['owners']>>;
```

- [ ] **Step 1: Write the failing tests.** `github.test.ts`: a `pull_request` payload with
      `installation: { id: 42 }` and `repository: { id: 7 }` gives
      `{ provider: 'github', installationId: '42', repositoryId: '7' }`; a payload without
      `installation` gives `null`; `installation: { id: 'x' }` gives `null`.
      `installations.test.ts` (PGlite, existing fixtures): an unknown Installation gives
      `Unattached`; an attached one with the repository selected gives `Chosen` with its Mode;
      unselected gives `NotChosen`; after `setInstallationSuspended(..., true)` gives `Suspended`.
      Route test: a `refused` outcome appends exactly one `webhookRefusalEvent` to the audit store
      and answers 200 `{ status: 'refused' }`.
- [ ] **Step 2: Run them.** `(cd packages/source-control && aube exec vitest run src/providers/github.test.ts)`
      and `(cd packages/database && aube exec vitest run src/installations.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** `webhookOwners()` reads `edition` from `settingsAuthority()`, looks up
      with `findDeliveryRepository(database(), …)`, and for `Chosen` reads the limits document from
      the authority's `organizations.read(organizationId)` (`null` when absent). Without a database
      URL it returns a lookup that answers `Unattached` and never calls `database()`. First check
      whether self-hosted webhooks run without Postgres today, and keep that working. The route
      passes `owners: await webhookOwners()`. For a `refused` outcome it appends
      `webhookRefusalEvent(outcome, now(), id)` to `auditLogStore`, where `id` is `audit_` plus a
      random UUID, and answers
      `{ status: 'refused', reason }` with status 200. `CODE_ZERO_CHECKOUT_PATH` stays the
      checkout (spec: "a self-hosted single checkout keeps working").
- [ ] **Step 4: Run them.** Same commands, then `aube run typecheck --filter=@code-zero/web --concurrency=1`.
      Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): record the Organization on webhook Tasks`

### Task 7: Open pull request 1

- [ ] **Step 1:** Run the five required checks. Expected: all PASS.
- [ ] **Step 2:** Ask the owner, then push and open the pull request into `redesign` with the
      `pr` skill and a PR Lens diagram (it crosses `api`, `config`, `source-control`, `database`
      and `apps/web`). The body names #91 and #92 and records two known costs: until plan 2B
      connects the installation service in `apps/web`, every managed-cloud delivery is
      `Unattached` and refused; and each event stream re-resolves its scope on every write (one
      session lookup, one membership query and one admin check per stream, up to 500 streams).

---

## Pull request 2: Task data (`feat/dashboard-task-data`)

Create with `wt switch --create feat/dashboard-task-data --base origin/feat/dashboard-access`.

### Task 8: Check kind

**Files:**

- Modify: `packages/core/shared/src/types.ts`, `packages/core/shared/src/index.ts`
- Modify: `packages/core/config/src/checks.ts`, `packages/core/config/src/index.ts`
- Modify: `packages/core/runner/src/boundary.ts` (`toCheckResult` sets `kind: null`)
- Modify: `packages/core/agent/src/agent.ts`, `packages/cli/src/index.ts` (doctor maps `.command`),
  test doubles that build a `CheckResult` (add `kind: null`)
- Test: `packages/core/config/src/checks.test.ts`, `packages/core/shared/src/evidence.test.ts`,
  `packages/core/agent/src/agent.test.ts`

**Interfaces:**

- Produces:

```ts
// shared/types.ts (moved from config; config re-exports both)
export const checkKinds: readonly ['lint', 'typecheck', 'test', 'build'];
export type CheckKind = (typeof checkKinds)[number];
export interface CheckResult {
  /* command, exitCode, stdout, stderr, durationMs */ kind: CheckKind | null;
}
export function checkOutcome(check: Pick<CheckResult, 'exitCode'>): 'pass' | 'fail';
// config/checks.ts
export interface PlannedCheck {
  readonly kind: CheckKind | null;
  readonly command: string;
}
export function inferCheckKind(command: string): CheckKind | null;
export function discoverChecks(probe: RepositoryProbe): PlannedCheck[];
export function resolveChecks(
  configured: readonly string[],
  probe: RepositoryProbe,
): PlannedCheck[];
```

- [ ] **Step 1: Write the failing tests.** `checks.test.ts`:

```ts
it('records the kind of each discovered Check', () => {
  expect(discoverChecks(probeWithScripts({ lint: 'oxlint', test: 'vitest' }))).toEqual([
    { kind: 'lint', command: 'npm run lint' },
    { kind: 'test', command: 'npm run test' },
  ]);
});
it('infers the kind of a configured command from its script name', () => {
  expect(inferCheckKind('aube run typecheck')).toBe('typecheck');
  expect(inferCheckKind('pnpm test:unit')).toBe('test');
  expect(inferCheckKind('make verify')).toBeNull();
});
```

`evidence.test.ts`: `checkOutcome({ exitCode: 0 })` is `pass`; `1` and `124` are `fail`.
`agent.test.ts`: a fix run with scripts `lint` and `test` returns
`result.checks.map((c) => c.kind)` equal to `['lint', 'test']`.

- [ ] **Step 2: Run them.** `(cd packages/core/config && aube exec vitest run src/checks.test.ts)`,
      the same for `shared` and `agent`. Expected: FAIL.
- [ ] **Step 3: Implement.** `inferCheckKind` takes the last whitespace token and matches it
      against `scriptCandidates`. `resolveChecks` maps configured strings through it. The agent
      records `{ ...(await runner.check(planned.command, timeout)), kind: planned.kind }`.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(agent): record the kind of each Check`

### Task 9: Finding location (folded into Task 10)

Pre-flight ruling F8: the location tests and code land in Task 10, so every commit type-checks.
The task number stays, so later references remain valid.

### Task 10: Every Finding the review produced

**Files:**

- Modify: `packages/core/shared/src/{types,evidence,index}.ts`, `packages/core/models/src/index.ts`,
  `packages/core/agent/src/{agent,validation,index}.ts`,
  `packages/source-control/src/providers/github-issues.ts`, `packages/source-control/src/conformance.ts`,
  `packages/forge/src/issue-gate.ts`, test fixtures that build `TaskResult` or `EvidenceBundle`
- Test: `packages/core/models/src/index.test.ts`, `packages/core/agent/src/agent.test.ts`,
  `packages/core/agent/src/validation.test.ts`,
  `packages/core/shared/src/evidence.test.ts`, `packages/source-control/src/providers/github-issues.test.ts`

**Interfaces:**

- Produces:

```ts
// shared
export interface FindingLocation {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
}
export interface ModelFinding {
  /* … */ location: FindingLocation | null;
} // 1-based, inclusive
// validateFinding signature unchanged; it adds one reason for a bad location
// validateFinding signature unchanged; it adds one reason for a bad location
export interface Finding extends ModelFinding {
  id: string;
  verdict: Verdict;
  rejectionReasons: string[];
} // changeRisk moves out
export interface AgentDecision {
  findings: ModelFinding[];
  changeRisk: ChangeRisk;
  plan: string[];
  acceptanceCriteria?: string[];
  changes: ProposedChange[];
  usage?: ModelCallUsage;
}
export interface TaskResult {
  /* … */ findings: Finding[];
  changeRisk: ChangeRisk | null;
} // `finding` removed
export interface EvidenceBundle {
  /* … */ findings: Finding[];
  changeRisk: ChangeRisk | null;
}
/** The first accepted Finding, else the first one, else null. */
export function primaryFinding(findings: readonly Finding[]): Finding | null;
// agent
export function aggregateVerdict(verdicts: readonly Verdict[]): Verdict;
export function scopeChanges(
  changes: readonly ProposedChange[],
  scope: readonly string[],
  maxChangedFiles: number,
): { changes: ProposedChange[] } | { reason: string };
```

- [ ] **Step 1: Write the failing tests.** `validation.test.ts` (the fixture file has 3 lines):

```ts
it('accepts a location inside a cited file', async () => {
  expect((await validateFinding(finding({ location: at('src/load.ts', 2, 3) }), POLICY, probe)).verdict).toBe('accepted');
});
it('rejects lines past the end of the file', async () => {
  const outcome = await validateFinding(finding({ location: at('src/load.ts', 3, 9) }), POLICY, probe);
  expect(outcome).toEqual({ verdict: 'rejected', reasons: ['The cited lines 3-9 are outside src/load.ts.'] });
});
it('rejects a location in a file the finding does not cite', ...);
it('rejects an end line before the start line', ...);
it('accepts a finding with no location', ...);
```

Models, agent, shared and source-control:

```ts
// models: the schema takes 1 to 10 Findings, each with a nullable location
it('refuses a decision with no Finding or more than ten', () => {
  expect(isAgentDecision({ ...decision, findings: [] })).toBe(false);
  expect(isAgentDecision({ ...decision, findings: Array(11).fill(modelFinding) })).toBe(false);
});
// agent
it('keeps every Finding with its own verdict', async () => {
  const result = await run(agentDeciding([supported('src/load.ts'), invented('src/ghost.ts')]), 'observe');
  expect(result.findings.map((f) => f.verdict)).toEqual(['accepted', 'rejected']);
  expect(result.findings.map((f) => f.id)).toEqual([`${result.id}_finding_1`, `${result.id}_finding_2`]);
  expect(result.verdict).toBe('accepted');
});
it('scopes the fix to the files of accepted Findings only', async () => {
  // change to src/ghost.ts, cited only by a rejected Finding → needs-human, file not written
});
it('needs a human when no Finding is accepted and one is inconclusive', ...);
it('completes with evidence when every Finding is rejected', ...);
it('ignores the Findings of a repair decision', ...); // the first validation stands
// agent (aggregateVerdict is exported from @code-zero/agent)
it('aggregates verdicts', () => {
  expect(aggregateVerdict(['rejected', 'accepted'])).toBe('accepted');
  expect(aggregateVerdict(['rejected', 'inconclusive'])).toBe('inconclusive');
  expect(aggregateVerdict(['rejected'])).toBe('rejected');
  expect(aggregateVerdict([])).toBe('inconclusive');
});
// shared
it('renders each Finding with its location', () => {
  const markdown = renderEvidenceMarkdown(bundleWith([at('src/a.ts', 3, 5), null]));
  expect(markdown).toContain('`src/a.ts:3-5`');
  expect(markdown).toContain('### Findings');
});
// source-control: the pull request title comes from primaryFinding, high-impact from bundle.changeRisk
```

- [ ] **Step 2: Run them.** `aube run test --filter=@code-zero/models --filter=@code-zero/agent --filter=@code-zero/shared --filter=@code-zero/source-control --filter=@code-zero/forge`.
      Expected: FAIL.
- [ ] **Step 3: Implement.** Location check in `validateFinding`: a file's line count is the number
      of `\n` plus one when the content does not end with `\n`; read the file through `probe.read`;
      an unreadable file rejects the location with the same reason. Schema
      `findings: z.array(modelFindingSchema).min(1).max(10)`, with
      `location: z.object({ path, startLine: z.int().min(1), endLine: z.int().min(1) }).nullable()`.
      In `SYSTEM_PROMPT` replace "report only the single highest-priority defect" with "report every
      defect repository evidence supports, highest priority first, at most 10", and ask for
      `location` as a 1-based inclusive line range or null. `UnconfiguredModelProvider` returns one
      Finding with `location: null`. The agent validates each Finding of the first decision, scopes
      writes to the union of accepted Findings' files, holds `autofix.minConfidence` against the
      lowest accepted confidence, and builds summaries from `primaryFinding`. `changeRisk` lives on
      the result. The evidence table gains a `Change risk` row. `github-issues.ts` and
      `issue-gate.ts` hold duplicated blocks today (`forge` replaces `source-control`); the edits to
      both are pre-existing duplication, not plan-mandated duplication. Tell the reviewer.
- [ ] **Step 4: Run them.** Same command, then `aube run typecheck --concurrency=1`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(agent): keep every Finding the review produced`

### Task 11: Diff base for the proposed fix

**Files:**

- Modify: `packages/core/shared/src/types.ts`, `packages/core/runner/src/boundary.ts`
- Modify: `packages/api/src/control-plane.ts`, `packages/api/src/operations.ts`, `packages/api/src/types.ts`,
  `packages/api/src/orpc/router.ts` and `packages/api/src/dashboard.ts` (where `TaskDetail` is built)
- Modify: exports in `packages/api/src/index.ts` (`taskFileChanges`, `TaskFileChange`) and
  `packages/core/shared/src/index.ts` (`BaseContent`)
- Create: `packages/api/src/file-changes.ts`, `packages/api/src/file-changes.test.ts`
- Modify: Runner test doubles in `agent.test.ts`, `operations.test.ts`, `sandbox.test.ts`
- Test: `packages/core/runner/src/index.test.ts`

**Interfaces:**

- Produces:

```ts
// shared
export type BaseContent =
  | { readonly _tag: 'Absent' }                  // the path does not exist at HEAD
  | { readonly _tag: 'Text'; readonly content: string }
  | { readonly _tag: 'Unavailable'; readonly reason: string }; // binary, too large, no HEAD
// runner: `git show HEAD:<path>` through the boundary; text above 512 KiB is Unavailable
Runner.readBase(path: string): Promise<BaseContent>;
// api
export interface ChangedFileSnapshot { path: string; contentBase64: string | null; base?: BaseContent } // absent on old records
export type TaskFileChange =
  | { readonly _tag: 'Added'; readonly path: string; readonly after: string }
  | { readonly _tag: 'Deleted'; readonly path: string; readonly before: string }
  | { readonly _tag: 'Modified'; readonly path: string; readonly before: string; readonly after: string }
  | { readonly _tag: 'Unavailable'; readonly path: string; readonly reason: string };
export function taskFileChanges(snapshot: readonly ChangedFileSnapshot[] | undefined): TaskFileChange[];
export interface TaskDetail extends DashboardTask { decision: DecisionAccess; fileChanges: TaskFileChange[] }
```

- [ ] **Step 1: Write the failing tests.** Runner, in a temporary git checkout as `index.test.ts`
      does: a committed file then modified gives `{ _tag: 'Text', content: <committed> }`; a new
      file gives `Absent`; a file with a NUL byte gives `Unavailable`; `readBase('../x')` and
      `readBase('.git/config')` reject. `file-changes.test.ts`:

```ts
it('pairs the base with the content after the change', () => {
  expect(taskFileChanges([{ path: 'a.ts', contentBase64: b64('new'), base: text('old') }]))
    .toEqual([{ _tag: 'Modified', path: 'a.ts', before: 'old', after: 'new' }]);
});
it('marks created and deleted files', ...);            // Absent + content → Added; Text + null → Deleted
it('reports a file whose content is not UTF-8 as unavailable', ...);
it('returns nothing for a snapshot stored before the base was recorded', () => {
  expect(taskFileChanges([{ path: 'a.ts', contentBase64: b64('new') }])).toEqual([]);
  expect(taskFileChanges(undefined)).toEqual([]);
});
```

`router.test.ts`: `tasks.get` returns `fileChanges` for a Task whose snapshot has a base.

- [ ] **Step 2: Run them.** `(cd packages/core/runner && aube exec vitest run src/index.test.ts)` and
      `(cd packages/api && aube exec vitest run src/file-changes.test.ts src/orpc/router.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** `snapshotChangedFiles` reads `runner.readBase(path)` beside the final
      bytes, while the lease is held. `taskFileChanges` decodes with `new TextDecoder('utf-8', { fatal: true })`.
      The base is `HEAD`: right for webhook runs; for a CLI run over uncommitted edits the diff
      includes those edits. Accepted; say so in the PR 2 body.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): record the base of each changed file`

### Task 12: Pull request, Mode and the legacy read

**Files:**

- Modify: `packages/source-control/src/contracts.ts`, `packages/source-control/src/providers/github.ts`
- Modify: `packages/api/src/types.ts`, `packages/api/src/operations.ts`, `packages/api/src/control-plane.ts`
- Create: `packages/api/src/stored-task.ts`, `packages/api/src/stored-task.test.ts`
- Modify: exports in `packages/api/src/index.ts` (`TaskSubject`) and
  `packages/source-control/src/index.ts` (`ChangeRequestDetails`)
- Note: spec "Task data" 1 already says a CLI Task records its Mode only (pre-flight F13).
- Test: `packages/source-control/src/providers/github.test.ts`, `packages/api/src/operations.test.ts`

**Interfaces:**

- Produces:

```ts
// source-control: filled by the GitHub parser from pull_request.title, .user.login, .html_url
export interface ChangeRequestDetails { readonly title: string; readonly author: string; readonly url: string }
export interface ChangeRequestRef { /* … */ details?: ChangeRequestDetails }
// api/types.ts
export type TaskSubject =
  | { readonly _tag: 'PullRequest'; readonly provider: string; readonly owner: string; readonly repo: string;
      readonly number: number; readonly details: ChangeRequestDetails | null }
  | { readonly _tag: 'Issue'; readonly owner: string; readonly repo: string; readonly number: number;
      readonly title: string; readonly url: string };
export interface DashboardTask { /* … */ mode?: RunMode; subject?: TaskSubject }
// operations.ts
RunTaskOptions.subject?: TaskSubject;
// stored-task.ts: the only reader of persisted Tasks; replaces isStoredTask
export function parseStoredTask(value: unknown): StoredTask | undefined;
```

- Controller ruling (plan 2B review): the payload of `tasks.get` (`TaskDetail`) carries the derived
  values the UI needs, so the browser never imports `@code-zero/shared` (it imports `node:crypto`):
  each Check gains `outcome: 'pass' | 'fail'` from `checkOutcome`, and the detail gains
  `primaryFindingId: string | null` from `primaryFinding`. Pin both in `stored-task.test.ts` or the
  `tasks.get` router test.

- [ ] **Step 0: STOP.** The controller confirms the public name `TaskSubject` with the owner before
      this task starts (it is a new public API name with no glossary entry). Keep the name as the
      proposal until then.
- [ ] **Step 1: Write the failing tests.** `github.test.ts`: a `pull_request` payload gives
      `changeRequest.details` `{ title, author, url }`; a title longer than 300 characters is cut to
      300; a payload without `html_url` gives no `details`. `operations.test.ts`: a webhook Task
      stores `mode` and `subject: { _tag: 'PullRequest', number: 7, details: { title: 'Fix load' … } }`;
      an issue Task stores `subject._tag === 'Issue'` with
      `url: 'https://github.com/acme/app/issues/12'`; a `tasks.create` Task stores `mode` and no
      `subject`. `stored-task.test.ts`:

```ts
it('reads a Task stored before the Findings list', () => {
  const task = parseStoredTask(LEGACY_RECORD); // result.finding with changeRisk, evidence.mode 'suggest', checks without kind
  expect(task?.result?.findings).toEqual([{ ...LEGACY_FINDING_WITHOUT_RISK, location: null }]);
  expect(task?.result?.changeRisk).toBe('behavioral');
  expect(task?.result?.checks.every((check) => check.kind === null)).toBe(true);
  expect(task?.evidence?.findings).toHaveLength(1);
  expect(task?.mode).toBe('suggest');
  expect(task).not.toHaveProperty('subject');
});
it('reads a legacy Task with no finding as no Findings', ...);
it('refuses a record without the Task fields', () => {
  expect(parseStoredTask({ id: 'x' })).toBeUndefined();
});
```

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/stored-task.test.ts src/operations.test.ts)`
      and the `github.test.ts` command from Task 6. Expected: FAIL.
- [ ] **Step 3: Implement.** `runTask` writes `mode: input.mode` and `subject` on the first
      `save`, so queued and running Tasks show both. `runReviewEvent` builds the subject from
      `event.changeRequest`, `runIssueTask` from the `IssueTask`. `PersistentTaskStore.get/list`
      and `sanitizeTask` use `parseStoredTask`. The legacy mapping lives only in `stored-task.ts`.
- [ ] **Step 4: Run them.** Same commands, then `aube test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): record the pull request and the Mode of each Task`

### Task 13: Open pull request 2

- [ ] **Step 1:** Run the five required checks. Expected: all PASS.
- [ ] **Step 2:** Ask the owner, then open the pull request onto `feat/dashboard-access` with the
      `pr` skill and a PR Lens diagram. The body states the prompt change and the move of
      `changeRisk` from a Finding to the result.

---

## Pull request 3: API filters and Mode (`feat/dashboard-api-filters`)

Create with `wt switch --create feat/dashboard-api-filters --base origin/feat/dashboard-task-data`.

### Task 14: `tasks.list` filters and cursor

**Files:**

- Create: `packages/api/src/task-query.ts`, `packages/api/src/task-query.test.ts`
- Modify: `packages/api/src/orpc/router.ts`, `packages/api/src/index.ts`, `apps/docs/content/1.guide/10.api/3.use-from-client.md`, `README.md`
- Test: `packages/api/src/orpc/router.test.ts`

**Interfaces:**

- Consumes: `DashboardTask.mode` (Task 12), `mayReadTask` (Task 1).
- Produces:

```ts
export const taskListInput: z.ZodType<
  | {
      repository?: string;
      status?: ControlPlaneTaskStatus[];
      mode?: RunMode[];
      createdFrom?: string;
      createdTo?: string;
      cursor?: string;
      limit: number; /* 1..100, default 50 */
    }
  | undefined
>; // `.optional()`: a bare `tasks.list()` stays valid; the handler applies defaults
export type TaskListInput = z.infer<typeof taskListInput>;
export interface TaskPage {
  tasks: DashboardTask[];
  nextCursor: string | null;
}
/** Newest `createdAt` first, ties by `id` descending. The cursor is `<createdAt>|<id>` of the last row. */
export function pageTasks(tasks: readonly DashboardTask[], query: TaskListInput): TaskPage;
// procedure: tasks.list(input: TaskListInput) → TaskPage (GET /tasks, filters as query parameters)
```

- [ ] **Step 1: Write the failing tests.** `task-query.test.ts`:

```ts
it('pages 50 Tasks at a time with a cursor, newest first, with no repeat', () => {
  const all = tasksCreatedAtMinutes(120);
  const first = pageTasks(all, parse({}));
  const second = pageTasks(all, parse({ cursor: first.nextCursor! }));
  const third = pageTasks(all, parse({ cursor: second.nextCursor! }));
  expect([first, second, third].map((page) => page.tasks.length)).toEqual([50, 50, 20]);
  expect(third.nextCursor).toBeNull();
  expect([...first.tasks, ...second.tasks, ...third.tasks].map((task) => task.id))
    .toEqual(idsNewestFirst(all));
});
it('filters by repository, status, Mode and creation range', ...);
it('continues after a cursor whose Task no longer matches the filter', ...); // position, not lookup
it('keeps Tasks with no recorded Mode out of a Mode filter', ...);
it('refuses a range whose start is after its end', () => {
  expect(taskListInput.safeParse({ createdFrom: T2, createdTo: T1 }).success).toBe(false);
});
it('refuses a malformed cursor', ...);
```

`router.test.ts`: a filtered `tasks.list` from a Member never returns another Organization's
Task, even when the filter matches it; `tasks.list()` with no argument still answers the first
page (`router.test.ts:260` and Task 2's tests call it bare).

- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/task-query.test.ts src/orpc/router.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** The router filters by scope first, then calls `pageTasks` on
      `toDashboardTask` rows. Dates use `z.iso.datetime()`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): filter and page tasks.list`

### Task 15: `audit.list` actor and action filters

**Files:**

- Modify: `packages/api/src/audit.ts`, `packages/api/src/orpc/router.ts`, `README.md`,
  `docs/architecture.md`, `apps/docs/content/1.guide/10.api/3.use-from-client.md`
- Test: `packages/api/src/audit.test.ts`, `packages/api/src/orpc/router.test.ts`

**Interfaces:**

- Produces:

```ts
export interface AuditLogQuery {
  limit?: number;
  cursor?: string;
  actor?: string /* exact actor.id */;
  action?: string; /* exact */
}
// procedure input gains actor and action: z.string().min(1).optional(); the admin gate stays
```

- [ ] **Step 1: Write the failing tests.** For `MemoryAuditLogStore` and `PersistentAuditLogStore`:
      with 3 records by `ops@example.test` and 2 by `dev@example.test`,
      `list({ actor: 'dev@example.test' })` returns 2 events newest first;
      `list({ action: 'approval.decided', limit: 1 })` returns 1 event and a `nextCursor`, and the
      next page returns the next matching one; a filter that matches nothing returns
      `{ events: [], nextCursor: null }`. `router.test.ts`: a non-admin session with filters is still
      refused with `/admin role/i`.
- [ ] **Step 2: Run them.** `(cd packages/api && aube exec vitest run src/audit.test.ts src/orpc/router.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** Both stores scan keys newest first, keep matches until `limit`, and
      return the key of the last returned record as `nextCursor` while unscanned keys remain.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): filter audit.list by actor and action`

### Task 16: Mode per Organization repository

The `organization_repository.mode` column and `select`'s optional Mode exist already; this task
adds the change of Mode. No migration.

**Files:**

- Modify: `packages/database/src/installations.ts`, `packages/database/src/index.ts`
- Modify: `packages/api/src/installations.ts`, `packages/api/src/orpc/installations.ts`, `packages/api/src/orpc/router.ts`
- Modify: `README.md`, `docs/architecture.md`, `apps/docs/content/1.guide/10.api/3.use-from-client.md`,
  and the router list in `apps/docs/content/1.guide/10.api/1.overview.md`
- Test: `packages/database/src/installations.test.ts`, `packages/api/src/orpc/installations.test.ts`

**Interfaces:**

- Produces:

```ts
// database
export function setOrganizationRepositoryMode(database: InstallationDatabase, organizationId: string,
  id: string, mode: OrganizationRepositoryMode): Promise<OrganizationRepositoryRecord | null>;
// api
InstallationStore.setRepositoryMode(organizationId: string, id: string, mode: 'observe' | 'suggest'): Promise<SelectedRepositoryView | null>;
export const setRepositoryModeInput: typeof removeRepositoryInput /* extended with */ & { mode: 'observe' | 'suggest' };
export function setOrganizationRepositoryMode(context: InstallationContext,
  input: z.infer<typeof setRepositoryModeInput>): Promise<SelectedRepositoryView>;
// procedure: organizationRepositories.setMode → PATCH /organizations/{organizationId}/repositories/{id}
```

- [ ] **Step 1: Write the failing tests.** Database (PGlite): setting `suggest` returns the record
      with `mode: 'suggest'` and `listOrganizationRepositories` shows it; an id of another
      Organization returns `null` and leaves that row unchanged; `'fix'` throws. API
      (`installations.test.ts` doubles): an owner gets the updated view and an audit
      `{ action: 'repository.mode.changed', outcome: 'success', target: { type: 'repository', id, mode } }`;
      a `member` role is refused with `/owner or admin/i` and an audited deny; an unknown id answers
      `NOT_FOUND` with an audit `outcome: 'failure'`; `mode: 'fix'` fails validation.
- [ ] **Step 2: Run them.** `(cd packages/database && aube exec vitest run src/installations.test.ts)` and
      `(cd packages/api && aube exec vitest run src/orpc/installations.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** The handler uses `manager(context, 'repository.mode', organizationId)`,
      as `select` does.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): change the Mode of an Organization repository`

### Task 17: Open pull request 3

- [ ] **Step 1:** Run the five required checks. Expected: all PASS.
- [ ] **Step 2:** Ask the owner, then open the pull request onto `feat/dashboard-task-data` with
      the `pr` skill and a PR Lens diagram (it crosses `api`, `database` and the docs).

---

## Interfaces for plan 2B

Plan 2B (UI) consumes exactly these, all exported from `@code-zero/api` or `@code-zero/shared`:

| Surface                                                          | Shape                                                                                                                                                                                                                                                   | Task     |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `dashboard.overview()`                                           | `DashboardOverview` of `DashboardTask[]`, scoped                                                                                                                                                                                                        | 2        |
| `GET /api/events`                                                | the same `DashboardOverview`, re-scoped per push; closes after sign-out                                                                                                                                                                                 | 3        |
| `tasks.list(TaskListWireInput)`                                  | `TaskPage { tasks: DashboardTask[]; nextCursor }`                                                                                                                                                                                                       | 14       |
| `tasks.get({ id })`                                              | `TaskDetail \| undefined` with `decision: DecisionAccess`, `fileChanges`                                                                                                                                                                                | 2, 4, 11 |
| `approvals.decide(approvalInput)`                                | `DashboardTask`; `FORBIDDEN`, `NOT_FOUND`, `PRECONDITION_FAILED`, `CONFLICT`                                                                                                                                                                            | 4        |
| `audit.list({ limit, cursor, actor, action })`                   | `AuditLogPage`                                                                                                                                                                                                                                          | 15       |
| `organizationRepositories.setMode({ organizationId, id, mode })` | `SelectedRepositoryView`                                                                                                                                                                                                                                | 16       |
| Types                                                            | `DashboardTask`, `TaskDetail`, `TaskSubject`, `ChangeRequestDetails`, `DecisionAccess`, `DecisionRefusal`, `TaskApproval`, `TaskFileChange`, `Finding`, `FindingLocation`, `CheckResult`, `CheckKind`, `TaskListInput`, `TaskListWireInput`, `TaskPage` | 2–14     |
| Functions                                                        | `checkOutcome`, `primaryFinding`                                                                                                                                                                                                                        | 8, 10    |

`TaskListWireInput` is `z.input<typeof taskListInput>`: what a caller sends, with `cursor` as the
`nextCursor` string and `limit` optional. Type a page's query state with it. `TaskListInput` is
the parsed form, with `cursor` decoded and `limit` defaulted; only `pageTasks` takes it.

A Task page shows the decision bar only for `decision._tag === 'Open'`, the recorded Approval for
`Decided`, and the disabled bar with its `reason` for `Closed`. The server uses the same
`decisionAccess`, so the UI cannot offer a decision the server refuses.

## Spec coverage

| Spec item                                                | Task        |
| -------------------------------------------------------- | ----------- |
| Access: reads require a principal, scoped (API change 5) | 1, 2, 3     |
| Access: webhook resolves the Organization                | 5, 6        |
| Access: no Organization → app administrators only        | 1, 4        |
| Access: every refusal audited                            | 2, 4, 5, 16 |
| API change 1 and decision 11                             | 4           |
| Task data 1 (pull request, issue)                        | 12          |
| Task data 2 (every Finding, location)                    | 10          |
| Task data 3 (diff base)                                  | 11          |
| Task data 4 (Check kind, pass or fail)                   | 8           |
| Task data 5 (Mode at creation)                           | 12          |
| Task data 6 (Organization)                               | 5, 6        |
| Stored Tasks keep reading                                | 11, 12      |
| API changes 2, 3, 4                                      | 14, 15, 16  |
