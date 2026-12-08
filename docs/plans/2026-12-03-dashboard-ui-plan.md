# Dashboard UI Implementation Plan (2B)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect the installation service in `apps/web`, then rebuild the Dashboard on the `Cz*`
layer: shell, Inbox, Task page, Tasks, Audit log, Repositories, Organization and onboarding.

**Architecture:** Seven stacked pull requests after plan 2A. Each page reads only the procedures
and types plan 2A exports. Decisions a test can pin (which Tasks wait, what a decision control
shows, how a diff splits into hunks, which onboarding step is current) are pure functions under
`apps/web/modules/*/utils`. Components render them through `Cz*`. A seeded Playwright fixture
drives the density e2e test and the before and after screenshots.

**Tech Stack:** Nuxt 4, Vue 3.5 (reactive props destructure, array `defineEmits`), UnoCSS through
`defineCodeZeroUno`, `Cz*` layer (`packages/ui/layer`), `@nuxtjs/i18n`, TanStack Vue Query with
the oRPC client (`$orpc`, `$orpcQuery`), VueUse, `@tanstack/vue-hotkeys`, Better Auth client,
Vitest (`unit` and `nuxt` projects), Playwright, `forges`, `diff` (jsdiff).

**Spec:** `docs/plans/2026-12-03-dashboard-design.md`, build-order items 4 to 9 and "Plan 2B starts
with a pull request that connects the installation service in apps/web". It consumes
`docs/plans/2026-12-03-dashboard-access-and-task-data-plan.md`, section "Interfaces for plan 2B",
exactly. Read both, `GLOSSARY.md`, `packages/ui/DESIGN.md`, and the `nuxt`, `vue`, `nuxt-i18n`,
`unocss`, `vue-testing-best-practices` and `orpc-server` skills in `.agents/skills/` before any task.
Visual reference: <https://drop.vitehub.dev/d/5x7n3mcd0ja3/code-zero-dashboard-r1> and
`~/scratch/code-zero-dashboard/proto/shots/` (`v-inbox-strip.png`, `v-task-columns.png`,
`v-empty-checklist.png`, `v-inbox-phone.png`, `menu.png`). Port the ideas into `Cz*` components.
Never copy the prototype markup.

## Global Constraints

- Pre-flight rulings F1 to F24 (`.superpowers/sdd/2026-12-03-dashboard-ui-plan/preflight.md`) are
  applied in place. Task numbers stay, so every reference remains valid.
- Seven stacked pull requests. PR 1 `feat/dashboard-installations` targets `redesign`: plan 2A
  was squash-merged into it (#95, #96, #97). Each later pull request stacks on the previous 2B
  pull request: PR 2 `feat/dashboard-shell`; PR 3 `feat/dashboard-inbox`; PR 4
  `feat/dashboard-task-page`; PR 5 `feat/dashboard-lists`; PR 6 `feat/dashboard-organization`;
  PR 7 `feat/dashboard-onboarding`. Each branch starts on the one before it.
- Create each branch with `wt switch --create <branch> --base origin/<parent>`. Read its `path`
  from `wt list --format=json` (called `$WT` below) and run every command there.
- Commits are unsigned in agent sessions, because no GPG TTY exists:
  `git -c commit.gpgsign=false commit`.
- Use `aube` for installs, scripts and binaries (`aube exec <bin>`). Never `pnpm` or `npx`.
- TypeScript only. Functional: no new classes. Vue: `<script setup lang="ts">`, reactive props
  destructure, array-form `defineEmits<{ name: [payload] }>()`, `defineModel`. Prefer VueUse over
  browser APIs (`useEventListener`, `useClipboard`, `useTimeAgo`/`formatTimeAgo`, `useMediaQuery`,
  `useScroll`, `useLocalStorage`).
- `_tag` discriminated unions for view states. Parse untrusted input (route query, oRPC errors)
  once, in the `utils` function that owns it.
- Plan 2A's interfaces are consumed by name and shape. Never redefine `DashboardTask`,
  `TaskDetail`, `DecisionAccess` or the other 2A types in `apps/web`. Import them with
  `import type` from `@code-zero/api` or `@code-zero/shared`. `ChangeRequestDetails` lives in
  `@code-zero/source-control` (`contracts.ts`), so `import type` from it is allowed too. A runtime
  import from `@code-zero/shared` is forbidden in client code: its index imports `node:crypto`.
- Delete `apps/web/modules/dashboard/types/dashboard.ts` in PR 2. It is a copy of the API types.
- `packages/ui` stays presentation only. Dashboard components live in `apps/web/modules`.
- Copy: English and Italian in `packages/i18n/locales/{en,it}/*.json` in the same task, then
  `aube run i18n:schema --filter=@code-zero/i18n` and `aube run i18n:check --filter=@code-zero/i18n`.
  Glossary terms only. Spec, verbatim: "Removed: "Control Plane", "operator", "board" as names for
  the Dashboard or the home." Labels: `needs you`, `Approve`, `Reject`, `Inbox`, `Audit log`,
  `pull request`, `Organization`, `Member`, `Installation`, `Invitation`. Mode values are never
  translated. UI strings follow Simplified Technical English.
- Spec, verbatim: "the UI hides a section that has no data instead of showing a placeholder."
- Phone: every new page works at 390 × 844 with the #83 patterns: the sidebar is the drawer from
  `useSidebarOpen`, touch targets are `max-md:h-11`, page actions collapse to icon buttons with an
  `sr-only` label, and tables collapse to one line per row with the state label, the repository
  and the age.
- Density: the Inbox keeps 12 or more Task rows at 1440 × 900. PR 3 pins it with an e2e test;
  every later PR keeps that test green.
- Each pull request adopts `Cz*` for what it touches. When `rg` over `apps/web/app`,
  `apps/web/modules` and `apps/web/dev` finds no use of `btn`, `btn-primary`, `btn-subtle`,
  `btn-link`, `chip` or `input-field`, that PR deletes the shortcut from `apps/web/uno.config.ts` and
  its case from `apps/web/test/unit/uno-shortcuts.test.ts`. `input-field`, `btn-subtle` and
  `btn-icon` live in `packages/ui/src/uno.ts`; delete them there only when `rg` over `apps/` finds
  no use.
- Every new Dashboard route gets a `routeRules` entry in `apps/web/nuxt.config.ts` with
  `{ appLayout: 'default', auth: { only: 'user' } }`. The one exemption is the install callback
  (`/onboarding/**`, Task 3): it is a transit page outside the shell, so it has no `appLayout`.
- Tests call an exported function or mount a component and assert what a person sees or what it
  emits. No test asserts on file contents, key counts or that a symbol exists. Failing test first.
- The e2e build: every e2e step builds only the Dashboard app with `aube -F @code-zero/web run build`.
  The full `aube run build` fails in `wt` worktrees, because turbo hashes `.git/HEAD`. The full
  build is CI's gate. If the Dashboard build also fails, say so in the pull request and let CI run
  e2e. Never report e2e as passed without a run.
- Run Nuxt tests with `(cd apps/web && aube exec vitest run --project nuxt <file>)`, unit tests with
  `--project unit`, e2e with
  `(aube -F @code-zero/web run build && cd apps/web && aube exec playwright test <file>)`.
- Required checks before each pull request: `aube run check:repo`, `aube run lint:ci`,
  `aube run typecheck --concurrency=1`, `aube test`, the e2e build, and
  `(cd apps/web && aube exec playwright test)`. CI runs the full `aube run build`. The machine has
  3.8 GB of RAM. If the docs build runs out of memory, say so in the pull request and let CI verify
  it.
- Evidence per the `pr-evidence` skill. PR 1 adds the capture spec. Every UI pull request captures
  `before` in its Task 0 on the parent branch and `after` in its last task, same routes, same
  scenario, 1440 × 900 and 390 × 844. Files go to the session scratchpad, never into the repository,
  and are attached with the `pr` skill.
- When a route, a shortcut or an environment variable changes, update
  `apps/docs/content/1.guide/13.frontend.md`, `4.environment-variables.md`, `16.deployment.md` and
  `README.md` in the same task. Each such task runs `rg` for the changed route, shortcut or
  variable over those four files and updates every hit.
- Commits follow Conventional Commits, subject under 70 characters, imperative, body lines at most
  100 characters.

## Review Focus

1. A Member with the `member` role opens a Task that needs a decision, in the inspector or on the
   Task page. Approve and Reject stay disabled and the reason shows; no keypress or form submit
   records a decision. Pinned in Tasks 13 and 18.
2. The Member switches the active Organization while the Inbox or a Task page is open. Rows of the
   previous Organization disappear at once, and a Task page of a Task now out of scope shows the
   not-found state. Pinned in Tasks 8 and 19.
3. Two owners decide the same Task. The second one gets `CONFLICT`, and the bar refetches the Task.
   If the refetch shows the recorded Approval, the bar shows it with its Member and time, no error
   shows, and no control stays enabled. If the Task is still open (the other claim did not finish),
   the bar says "Another decision is in progress. Try again." and enables the controls again.
   Pinned in Tasks 13 and 18.
4. A Task stored before plan 2A (no `subject`, no `mode`, empty `fileChanges`, Findings without a
   location, Checks with `kind: null`) renders every page without an empty section, a dash
   placeholder or a throw. Pinned in Tasks 12, 14, 17 and 19.
5. A signed-out visitor, or a deployment without the installation service, opens a new route
   (`/tasks`, `/tasks/<id>`, `/repositories`, `/organization/installations`, `/settings/profile`).
   A guest goes to the sign-in page. A deployment without the service shows the CLI and
   configuration path instead of an error. Pinned in Tasks 9, 19, 21, 23, 27 and 31.

---

## Dependency on plan 2A

Plan 2A is on `origin/redesign` (squash merges #95, #96 and #97, `34fd771`). PR 1 starts on
`origin/redesign`. 2B uses these 2A surfaces and nothing else from 2A:

| Surface (2A name)                                                                                                                                                                                                                                                                                        | Used by 2B tasks |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `dashboard.overview()` → `DashboardOverview`                                                                                                                                                                                                                                                             | 7, 12–14, 23, 31 |
| `GET /api/events` (re-scoped per push)                                                                                                                                                                                                                                                                   | 7, 14            |
| `tasks.get({ id })` → `TaskDetail \| undefined`                                                                                                                                                                                                                                                          | 13, 17–19        |
| `approvals.decide(...)`, errors `FORBIDDEN` `NOT_FOUND` `PRECONDITION_FAILED` `NOT_IMPLEMENTED`, and `CONFLICT` for a final Approval or a lost claim (retryable)                                                                                                                                         | 13, 18           |
| `tasks.list(TaskListWireInput)` → `TaskPage`                                                                                                                                                                                                                                                             | 21               |
| `audit.list({ limit, cursor, actor, action })` → `AuditLogPage`                                                                                                                                                                                                                                          | 22               |
| `organizationRepositories.setMode({ organizationId, id, mode })`                                                                                                                                                                                                                                         | 23               |
| `InstallationStore.setRepositoryMode` (2A Task 16): 2B's Postgres store implements it                                                                                                                                                                                                                    | 2                |
| `organizationMemberships()` (`apps/web/server/utils/memberships.ts`)                                                                                                                                                                                                                                     | 2                |
| Types `DashboardTask` (`mode?`, `subject?`, `organizationId?`), `TaskDetail`, `TaskSubject`, `ChangeRequestDetails`, `DecisionAccess`, `DecisionRefusal`, `TaskApproval`, `TaskFileChange`, `Finding`, `FindingLocation`, `CheckResult`, `TaskDetailCheck`, `CheckKind`, `TaskListWireInput`, `TaskPage` | all UI tasks     |

`tasks.get` answers the lead Finding as `TaskDetail.primaryFindingId` (picked by
`findingForVerdict`) and each Check with `outcome`. The inspector and the Task page use those
values and derive neither. Overview rows (`DashboardTask`) carry Checks without an outcome, so
`task-view.ts` mirrors `checkOutcome` once, in `checkPassed`, for those rows only. The browser
cannot import `@code-zero/shared` (see Global Constraints).

## File Structure

| File                                                                                              | Responsibility                                           | PR  |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --- |
| `packages/forge/src/installations.ts`                                                             | `githubAppInstallations`: install URL, user check, repos | 1   |
| `packages/source-control/src/providers/github.ts`                                                 | `githubInstallationChange` (suspend, unsuspend, delete)  | 1   |
| `packages/database/src/installations.ts`                                                          | `findInstallation`, `removeInstallation`                 | 1   |
| `packages/api/src/audit.ts`                                                                       | `installationChangeEvent`                                | 1   |
| `apps/web/server/utils/installations.ts`                                                          | `installationServiceFromEnvironment`, Postgres store     | 1   |
| `apps/web/server/api/capabilities.get.ts`                                                         | `installations: boolean`                                 | 1   |
| `apps/web/app/pages/onboarding/github/callback.vue`, `modules/onboarding/utils/callback.ts`       | The install callback, `callbackOutcome`                  | 1   |
| `apps/web/test/e2e/fixtures/dashboard.ts`, `test/e2e/evidence.spec.ts`                            | Seeded oRPC responses, screenshot capture                | 1   |
| `apps/web/modules/dashboard/composables/useDashboardOverview.ts`                                  | One overview query and stream for the shell and pages    | 2   |
| `apps/web/modules/shared/components/app/{Sidebar,AccountMenu,LiveIndicator,Navbar}.vue`           | Shell                                                    | 2   |
| `apps/web/modules/shared/utils/navigation.ts`                                                     | `navigationEntries`, `overlayReturnPath`                 | 2   |
| `apps/web/modules/account/**`, `app/pages/(dashboard)/settings/[section].vue`                     | User settings overlay                                    | 2   |
| `apps/web/modules/organizations/utils/roles.ts`                                                   | `managesOrganization`                                    | 2   |
| `apps/web/modules/dashboard/utils/task-view.ts`                                                   | Inbox, table and inspector derivations                   | 3   |
| `apps/web/modules/dashboard/utils/decision.ts`                                                    | `decisionView`, `decisionFailure`                        | 3   |
| `apps/web/modules/dashboard/components/inbox/*`, `task/{Table,Inspector}.vue`                     | Inbox                                                    | 3   |
| `apps/web/modules/dashboard/utils/diff.ts`, `packages/ui/layer/components/Diff.vue`               | Hunks, line numbers                                      | 4   |
| `apps/web/modules/dashboard/components/task/{Facts,Findings,FileDiff,Checks,Log,DecisionBar}.vue` | Task page                                                | 4   |
| `apps/web/modules/dashboard/utils/task-filters.ts`, `app/pages/(dashboard)/tasks/index.vue`       | Tasks page                                               | 5   |
| `apps/web/modules/audit/utils/audit-filters.ts`, `modules/audit/components/Table.vue`             | Audit log                                                | 5   |
| `apps/web/modules/repositories/**`, `app/pages/(dashboard)/repositories.vue`                      | Repositories                                             | 5   |
| `apps/web/app/pages/(dashboard)/organization.vue`, `organization/*.vue`                           | Organization sections                                    | 6   |
| `apps/web/config/design-route.ts`, `apps/web/dev/pages/billing.vue`                               | Billing, development server only                         | 6   |
| `apps/web/modules/onboarding/utils/steps.ts`, `modules/dashboard/components/inbox/Checklist.vue`  | Onboarding                                               | 7   |

---

## Pull request 1: Connect the installation service (`feat/dashboard-installations`)

`installations.*` and `organizationRepositories.*` answer `NOT_IMPLEMENTED` today because
`apps/web/server/routes/rpc/[...].ts` and `apps/web/server/api/v1/[...].ts` never put
`installations` into the oRPC context (`requireService` in `packages/api/src/orpc/installations.ts`).
`apps/web` has no `InstallationProvider`, no `InstallationStore` over Postgres and no state secret.
This pull request adds all three, the install callback, the Installation webhook events, and the
seeded e2e fixture the UI pull requests use.

### Task 0: Branch and baseline

- [ ] **Step 1: Enter the branch.** `wt switch feat/dashboard-installations` (the branch exists,
      based on `origin/redesign`), then read `$WT` from `wt list --format=json`.
- [ ] **Step 2: Confirm 2A is in the branch.**
      `git fetch origin && git merge-base --is-ancestor origin/redesign HEAD && echo present`.
      Expected: `present`. If it prints nothing, stop and ask the controller.
- [ ] **Step 3:** `aube ci && aube test`. Expected: PASS. Record failures that exist before any change.

### Task 1: GitHub App installations in `packages/forge`

**Files:**

- Create: `packages/forge/src/installations.ts`, `packages/forge/src/installations.test.ts`
- Modify: `packages/forge/src/index.ts`, `CLAUDE.md` (the `packages/forge` line: `apps/web` now
  imports it for installations)

**Interfaces:**

- Produces:

```ts
export interface GithubAppInstallationsOptions {
  readonly appId: string;
  readonly privateKey: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly slug: string;
  readonly fetch?: FetchLike; // from 'forges'
}
export interface InstalledAccount {
  readonly login: string;
  readonly type: string;
}
export type InstallationClaim =
  | { readonly _tag: 'Verified'; readonly account: InstalledAccount }
  | { readonly _tag: 'NotVerified' };
export interface InstallationRepository {
  readonly externalId: string;
  readonly owner: string;
  readonly name: string;
  readonly private: boolean;
  readonly archived: boolean;
}
export interface GithubAppInstallations {
  installUrl(state: string): string;
  verifyUser(input: { installationId: string; userCode: string }): Promise<InstallationClaim>;
  repositories(installationId: string): Promise<InstallationRepository[]>;
}
export function githubAppInstallations(
  options: GithubAppInstallationsOptions,
): GithubAppInstallations;
```

- [ ] **Step 1: Write the failing tests** with a recording fake `fetch`:

```ts
it('sends the person to the app install page with the state', () => {
  expect(installations().installUrl('s.t'))
    .toBe('https://github.com/apps/code-zero/installations/new?state=s.t');
});
it('verifies an installation the user can see', async () => {
  // POST https://github.com/login/oauth/access_token → { access_token: 'u' }
  // GET https://api.github.com/user/installations?per_page=100 → [{ id: 42, account: { login: 'acme', type: 'Organization' } }]
  expect(await installations().verifyUser({ installationId: '42', userCode: 'c' }))
    .toEqual({ _tag: 'Verified', account: { login: 'acme', type: 'Organization' } });
});
it('does not verify an id missing from every page of the user installations', ...); // 2 pages via Link
it('does not verify when GitHub refuses the code', ...); // body { error: 'bad_verification_code' }
it('throws ForgeRequestError when GitHub cannot be reached', ...); // fetch rejects, 500
it('lists the repositories of an installation with their GitHub ids', async () => {
  expect(await installations().repositories('42')).toEqual([
    { externalId: '7', owner: 'acme', name: 'app', private: true, archived: false }]);
});
it('skips a repository that GitHub sends without an id', ...); // forges ref with no externalId
it('never puts the client secret or a user token into an error message', ...);
```

- [ ] **Step 2: Run them.** `(cd packages/forge && aube exec vitest run src/installations.test.ts)`.
      Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `verifyUser` exchanges the code with `client_id` and `client_secret`
      (`Accept: application/json`), then walks `GET /user/installations` pages by the `Link`
      header. An OAuth `error` body is `NotVerified`; a transport or 5xx failure throws
      `ForgeRequestError`. `repositories` uses the `forges` GitHub provider built through
      `connectionFactory` with `auth: { type: 'app', appId, privateKey }` and collects
      `installations.repos(installationId)`; `externalId` is `ref.externalId`. `externalId` is
      optional in `forges@0.1.0`, so a ref without it is skipped.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(forge): verify and list GitHub App installations`

### Task 2: The installation service in `apps/web`

**Files:**

- Create: `apps/web/server/utils/installations.ts`, `apps/web/test/unit/installations.test.ts`
- Modify: `packages/database/src/installations.ts`, `packages/database/src/index.ts`
- Modify: `apps/web/package.json` (`@code-zero/forge: workspace:*`), `apps/web/server/routes/rpc/[...].ts`,
  `apps/web/server/api/v1/[...].ts`, `apps/web/server/api/capabilities.get.ts`
- Modify: `apps/web/modules/auth/composables/useAuthCapabilities.ts` (type and closed default)
- Modify: `apps/web/.env.example`, `apps/web/wrangler.jsonc` (secret names only),
  `apps/docs/content/1.guide/4.environment-variables.md`, `16.deployment.md`, `README.md` (the
  environment variable table)
- Test: `packages/database/src/installations.test.ts`

**Interfaces:**

- Consumes: `githubAppInstallations` (Task 1); `createInstallationState`, `InstallationService`,
  `InstallationStore`, `InstallationVerificationError`, `RepositoryModeChange` (`@code-zero/api`,
  #84); `organizationMemberships()`, `InstallationStore.setRepositoryMode` and
  `setOrganizationRepositoryMode` → `OrganizationRepositoryModeChange` (2A Tasks 1, 16).
- Produces:

```ts
// packages/database: the type is exported from src/index.ts, because the signatures below name it
export type InstallationDatabase = PgDatabase<PgQueryResultHKT, Schema>;
export function findInstallation(
  database: InstallationDatabase,
  organizationId: string,
  id: string,
): Promise<InstallationRecord | null>;
export function removeInstallation(
  database: InstallationDatabase,
  provider: string,
  externalId: string,
): Promise<boolean>; // cascades to organization_repository
// apps/web/server/utils/installations.ts
export type InstallationSettings =
  | { readonly _tag: 'Off' } // no variable set
  | { readonly _tag: 'Incomplete'; readonly missing: readonly string[] }
  | {
      readonly _tag: 'On';
      readonly github: GithubAppInstallationsOptions;
      readonly stateSecret: string;
    };
export function installationSettingsFromEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): InstallationSettings;
export function postgresInstallationStore(database: () => InstallationDatabase): InstallationStore;
/** Record to view for `setRepositoryMode`: keeps `previousMode`, so the audit event can name it. */
export function repositoryModeChangeView(
  change: OrganizationRepositoryModeChange,
): RepositoryModeChange;
export function installationProvider(github: GithubAppInstallations): InstallationProvider;
/**
 * `undefined` for `Off` and for `Incomplete`: `installations.*` then answer `NOT_IMPLEMENTED`, as
 * today, and every other procedure keeps working. `Incomplete` logs the missing names once.
 */
export function installationService(): InstallationService | undefined;
// /api/capabilities answers AuthCapabilities & { installations: boolean }
export type DashboardCapabilities = AuthCapabilities & { readonly installations: boolean };
```

Variables (from `docs/plans/2026-11-08-onboarding-installation-design.md`): `GITHUB_APP_ID`,
`GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_SLUG`,
`ONBOARDING_STATE_SECRET` (at least 32 characters). The App's webhook uses the existing
`GITHUB_WEBHOOK_SECRET`; do not add `GITHUB_APP_WEBHOOK_SECRET`.

- [ ] **Step 1: Write the failing tests.** `installations.test.ts` (unit):

```ts
it('stays off when no installation variable is set', () => {
  expect(installationSettingsFromEnvironment({})).toEqual({ _tag: 'Off' });
});
it('names every missing variable when only some are set', () => {
  expect(installationSettingsFromEnvironment({ GITHUB_APP_ID: '1' })).toEqual({
    _tag: 'Incomplete', missing: ['GITHUB_APP_PRIVATE_KEY', 'GITHUB_APP_CLIENT_ID',
      'GITHUB_APP_CLIENT_SECRET', 'GITHUB_APP_SLUG', 'ONBOARDING_STATE_SECRET'] });
});
it('refuses a state secret shorter than 32 characters', ...); // Incomplete, names ONBOARDING_STATE_SECRET
it('turns on with every variable set', ...);
it('turns NotVerified into InstallationVerificationError', async () => {
  await expect(installationProvider(fakeGithub({ _tag: 'NotVerified' }))
    .verify({ installationId: '42', userCode: 'c' })).rejects.toBeInstanceOf(InstallationVerificationError);
});
it('keeps the Mode a change replaced', () => {
  expect(repositoryModeChangeView(modeChange({ previousMode: 'observe', mode: 'suggest' })))
    .toMatchObject({ previousMode: 'observe', repository: { mode: 'suggest' } });
});
it('gives no service when the configuration is incomplete', ...); // GITHUB_APP_ID only → undefined
```

`packages/database/src/installations.test.ts` (PGlite): `findInstallation` returns the row for its
Organization and `null` for another Organization; `removeInstallation` returns `true`, then
`listOrganizationRepositories` of that Organization is empty; an unknown id returns `false`.

- [ ] **Step 2: Run them.** `(cd apps/web && aube exec nuxt prepare && aube exec vitest run --project unit test/unit/installations.test.ts)`
      and `(cd packages/database && aube exec vitest run src/installations.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** `postgresInstallationStore` maps records to `InstallationView` and
      `SelectedRepositoryView`; `membership` delegates to `organizationMemberships()`; `attach`
      maps `InstallationAlreadyAttachedError` to `{ ok: false, reason: 'taken' }`; `find` reads
      through `findInstallation`; `setRepositoryMode` calls `setOrganizationRepositoryMode` and
      maps the result through `repositoryModeChangeView` (`null` stays `null`). Both transports
      add `installations: installationService()` beside `settings`. `installationService()` never
      throws: a partial configuration must not take down `tasks.list` or `dashboard.overview`,
      which share the context build. The capabilities route answers
      `installations: installationSettingsFromEnvironment(process.env)._tag === 'On'`, so
      `Incomplete` answers `false`. Run `rg` for each new variable over the four docs files
      (Global Constraints) and update every hit.
- [ ] **Step 4: Run them.** Same commands, then `aube run typecheck --filter=@code-zero/web --concurrency=1`.
      Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): connect the installation service`

### Task 3: The install callback

**Files:**

- Create: `apps/web/modules/onboarding/index.ts`, `apps/web/modules/onboarding/utils/callback.ts`,
  `apps/web/modules/onboarding/utils/callback.test.ts`, `apps/web/app/pages/onboarding/github/callback.vue`
- Modify: `apps/web/nuxt.config.ts` (`'/onboarding/**': { auth: { only: 'user' } }`; no `appLayout`,
  because the callback is a transit page outside the shell, per Global Constraints),
  `packages/i18n/locales/{en,it}/organizations.json`, and every hit of `rg "/onboarding"` over the
  four docs files (Global Constraints)

**Interfaces:**

- Produces:

```ts
export type CallbackOutcome =
  | {
      readonly _tag: 'Complete';
      readonly input: { state: string; installationId: string; code: string };
    }
  | { readonly _tag: 'Requested' } // setup_action=request: a GitHub owner must approve first
  | { readonly _tag: 'Invalid' };
export function callbackOutcome(query: LocationQuery): CallbackOutcome;
/** Where the callback sends the Member after `installations.complete`. PR 7 reads `installation`. */
export function afterInstallPath(installation: { id: string }): string; // '/?installation=<id>'
```

- [ ] **Step 1: Write the failing tests** in `callback.test.ts`:

```ts
it('completes with the three values GitHub sends back', () => {
  expect(callbackOutcome({ installation_id: '42', code: 'c', state: 's', setup_action: 'install' }))
    .toEqual({ _tag: 'Complete', input: { state: 's', installationId: '42', code: 'c' } });
});
it('reports a request that waits for a GitHub owner', ...);    // setup_action=request → Requested
it('refuses a missing code, state or id, and repeated values', ...); // code: ['a','b'] → Invalid
```

- [ ] **Step 2: Run them.** `(cd apps/web && aube exec vitest run --project unit modules/onboarding/utils/callback.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** The page runs `callbackOutcome(useRoute().query)` once. `Complete`
      calls `$orpc.installations.complete(input)` and `navigateTo(afterInstallPath(view))`.
      `Requested`, `Invalid` and a failed call render `CzEmptyState` with one sentence and a
      `CzButton` link to `/`. Error copy names the cause from the `ORPCError` code
      (`FORBIDDEN`: the link expired or is not yours; `CONFLICT`: another Organization holds it;
      `BAD_GATEWAY`: GitHub could not be reached). Never render the server message.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): complete a GitHub App installation`

### Task 4: Installation webhook events

**Files:**

- Modify: `packages/source-control/src/providers/github.ts`, `packages/source-control/src/index.ts`
- Modify: `packages/api/src/audit.ts`, `packages/api/src/index.ts`
- Modify: `apps/web/server/routes/webhooks/github.post.ts`
- Test: `packages/source-control/src/providers/github.test.ts`, `packages/api/src/audit.test.ts`

**Interfaces:**

- Consumes: `setInstallationSuspended` (#84), `removeInstallation` (Task 2), `verifyWebhook`.
- Produces:

```ts
export type InstallationChange = {
  readonly _tag: 'Suspended' | 'Unsuspended' | 'Deleted';
  readonly installationId: string;
};
export function githubInstallationChange(
  event: string,
  payload: unknown,
): InstallationChange | null;
export function installationChangeEvent(
  change: InstallationChange,
  at: string,
  id: string,
): AuditEvent;
// action: 'installation.suspended' | 'installation.unsuspended' | 'installation.deleted'
// actor { type: 'system', id: 'github-webhook' }, target { type: 'installation', id }, outcome 'success'
```

- [ ] **Step 1: Write the failing tests.** `github.test.ts`: event `installation` with
      `action: 'suspend'` and `installation.id: 42` gives `{ _tag: 'Suspended', installationId: '42' }`;
      `unsuspend` and `deleted` map likewise; `created`, a `pull_request` event and a non-numeric
      id give `null`. `audit.test.ts`: `installationChangeEvent({ _tag: 'Deleted', installationId: '42' }, T, 'audit_1')`
      matches the shape above.
- [ ] **Step 2: Run them.** `(cd packages/source-control && aube exec vitest run src/providers/github.test.ts)`
      and `(cd packages/api && aube exec vitest run src/audit.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** In the route, after the secret check and before the
      `CODE_ZERO_CHECKOUT_PATH` check: verify the signature, then a non-null change updates the
      store (`Suspended`/`Unsuspended` → `setInstallationSuspended`, `Deleted` →
      `removeInstallation`), appends the audit event to `auditLogStore`, and answers
      `{ status: 'accepted' }`. A bad signature answers 400 as today. When
      `installationService()` is `undefined` (the service is `Off`), the route ignores the
      Installation event and goes on as today.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): track suspended and deleted installations`

### Task 5: Seeded e2e fixture and screenshot capture

**Files:**

- Create: `apps/web/test/e2e/fixtures/dashboard.ts`, `apps/web/test/e2e/evidence.spec.ts`

**Interfaces:**

- Produces:

```ts
export type DashboardScenario = 'busy' | 'empty' | 'member';
/**
 * busy: 23 Tasks, 3 `needs-human` without an Approval, mixed Modes, Checks, Findings, one legacy
 * Task. At least one waiting Task is inconclusive with no Checks and no `fileChanges`: 2A stops an
 * inconclusive Task before any write. member: the active Member holds the `member` role.
 */
export function scenarioOverview(scenario: DashboardScenario, now: Date): DashboardOverview;
export function scenarioDetail(scenario: DashboardScenario, id: string): TaskDetail | undefined;
/** Answers `/rpc/<path>` with the oRPC body (`RPCSerializer` from '@orpc/client') and `/api/events`
 *  with one `data:` frame of the same overview. Per scenario it also answers `/api/capabilities`
 *  (`installations` included) and the Better Auth Organization reads that `useOrganizations` and
 *  `useActiveMember` call (`organization/list`, the active Member). Later PRs add procedures to
 *  `answers`. */
export function seedDashboard(
  page: Page,
  scenario: DashboardScenario,
  answers?: Readonly<Record<string, unknown>>,
): Promise<void>;
```

`evidence.spec.ts` runs only when `EVIDENCE_DIR` is set (`test.skip` otherwise). It reads
`EVIDENCE_ROUTES` (comma list) and `EVIDENCE_SCENARIO`, signs in with `mockAuthSession`, seeds, and
writes `<route>-<width>.png` at 1440 × 900 and 390 × 844.

- [ ] **Step 1: Write the failing check.** In `dashboard.spec.ts` add
      `test('shows seeded Tasks', ...)`: `seedDashboard(page, 'busy')`, `goto('/')`, then
      `expect(page.getByText(BUSY_FIRST_ID)).toBeVisible()`.
- [ ] **Step 2: Run it.** The e2e build (Global Constraints), then
      `(cd apps/web && aube exec playwright test test/e2e/dashboard.spec.ts)`.
      Expected: FAIL, fixture not found.
- [ ] **Step 3: Implement** the fixture and the capture spec. Fixture Tasks use the 2A types, so
      the typecheck catches drift.
- [ ] **Step 4: Run it.** Same command, then
      `EVIDENCE_DIR=<scratchpad>/pr1 EVIDENCE_ROUTES=/ EVIDENCE_SCENARIO=busy aube exec playwright test test/e2e/evidence.spec.ts`.
      Expected: PASS and two PNG files.
- [ ] **Step 5: Commit.** `test(dashboard): seed the Dashboard for e2e tests`

### Task 6: Open pull request 1

- [ ] **Step 1:** Run the required checks. Expected: all PASS.
- [ ] **Step 2:** Ask the owner, then open the pull request onto `redesign` with
      the `pr` skill and a PR Lens diagram (it crosses `forge`, `source-control`, `database`, `api`
      and `apps/web`). Evidence: the callback error screen and the `verifyUser` snippet.

---

## Pull request 2: Shell (`feat/dashboard-shell`)

Create with `wt switch --create feat/dashboard-shell --base origin/feat/dashboard-installations`.

### Task 0: Before screenshots

- [ ] **Step 1:** On the new branch, before any change:
      `EVIDENCE_DIR=<scratchpad>/pr2/before EVIDENCE_ROUTES=/,/audit,/settings,/organizations EVIDENCE_SCENARIO=busy aube exec playwright test test/e2e/evidence.spec.ts`
      (after the e2e build, Global Constraints). Expected: 8 PNG files.

### Task 7: One overview for the shell and the pages

**Files:**

- Create: `apps/web/modules/dashboard/composables/useDashboardOverview.ts`,
  `apps/web/modules/shared/utils/navigation.ts`, `apps/web/modules/shared/utils/navigation.test.ts`
- Modify: `apps/web/app/pages/(dashboard)/index.vue`, `apps/web/app/layouts/default.vue`,
  `apps/web/modules/organizations/composables/useOrganizations.ts`
- Modify (every user of `types/dashboard.ts`; type imports switch to `@code-zero/api`, and
  `DashboardTaskStatus` becomes `ControlPlaneTaskStatus`): `apps/web/modules/dashboard/index.ts`,
  `apps/web/modules/dashboard/components/task/{Table,Inspector,Status,Timeline}.vue`,
  `apps/web/modules/dashboard/components/RunnerMetrics.vue`,
  `apps/web/modules/dashboard/composables/useLiveOverview.ts`,
  `apps/web/test/nuxt/components/{TaskInspector,TaskTable}.spec.ts`
- Delete: `apps/web/modules/dashboard/types/dashboard.ts`

**Interfaces:**

- Consumes: `DashboardOverview` (2A), `useLiveOverview(queryKey)` (existing).
- Produces:

```ts
export interface DashboardOverviewState {
  overview: ComputedRef<DashboardOverview>; // empty overview until the first answer
  live: ComputedRef<'live' | 'stale' | 'connecting'>;
  refresh(): Promise<void>;
}
export function useDashboardOverview(): DashboardOverviewState; // one query key for the whole app
/** Called once, by the default layout: runs `useLiveOverview` and writes `useState('dashboard-live')`. */
export function useDashboardStream(): void;
export type NavigationKey = 'inbox' | 'tasks' | 'repositories' | 'audit';
export interface NavigationEntry {
  key: NavigationKey;
  to: string;
  icon: string;
  labelKey: string;
  count: { value: number; tone: 'accent' | 'neutral' } | null;
}
export function navigationEntries(input: {
  overview: DashboardOverview;
  repositories: number | null;
  pages: ReadonlySet<NavigationKey>;
}): NavigationEntry[];
```

`pages` lists the routes that exist on the branch, so PR 2 passes `inbox` and `audit`, and PR 5
adds `tasks` and `repositories`. `useOrganizations().setActive` also calls
`queryClient.resetQueries()` after a successful switch. `invalidateQueries` would keep the previous
Organization's rows on screen until the refetch answers, and the stream re-scopes only on its next
push; Review Focus 2 asks for "at once".

- [ ] **Step 1: Write the failing tests** in `navigation.test.ts`:

```ts
it('counts the Tasks that need the Member on Inbox, in the accent tone', () => {
  const [inbox] = navigationEntries({ overview: overviewWith({ awaitingApproval: 3 }), repositories: 7, pages: ALL });
  expect(inbox).toMatchObject({ key: 'inbox', to: '/', count: { value: 3, tone: 'accent' } });
});
it('shows the Task total and the repository total in the neutral tone', ...);
it('shows no count for repositories while the deployment has no installation service', ...); // repositories: null → count null
it('lists only the pages that exist', () => {
  expect(navigationEntries({ ..., pages: new Set(['inbox', 'audit']) }).map((e) => e.key)).toEqual(['inbox', 'audit']);
});
```

- [ ] **Step 2: Run them.** `(cd apps/web && aube exec vitest run --project unit modules/shared/utils/navigation.test.ts)`. Expected: FAIL.
- [ ] **Step 3: Implement.** `useDashboardOverview` holds the `useQuery` that `index.vue` holds
      today; every caller shares it through the query key. The stream opens once, in
      `app/layouts/default.vue`, through `useDashboardStream`, so a page never opens a second
      `EventSource`. `useDashboardStream` wraps `useLiveOverview` unchanged, so 2A's sign-out
      probe and its `/login` redirect stay. No module-scope state: it would leak between SSR
      requests. `live` is `connecting` before the first message.
- [ ] **Step 4: Run them.** Same command and `aube run typecheck --filter=@code-zero/web --concurrency=1`. Expected: PASS.
- [ ] **Step 5: Commit.** `refactor(dashboard): share one overview across the shell`

### Task 8: Sidebar and account menu

**Files:**

- Modify: `apps/web/modules/shared/components/app/Sidebar.vue`
- Create: `apps/web/modules/shared/components/app/AccountMenu.vue`,
  `apps/web/modules/organizations/utils/roles.ts`, `apps/web/modules/organizations/utils/roles.test.ts`,
  `apps/web/modules/organizations/composables/useActiveMember.ts`,
  `apps/web/test/nuxt/components/AccountMenu.spec.ts`
- Delete: `apps/web/modules/auth/components/UserMenu.vue`, `apps/web/test/nuxt/components/UserMenu.spec.ts`,
  `apps/web/modules/organizations/components/Switcher.vue`
- Modify: `packages/i18n/locales/{en,it}/{dashboard,common}.json`, `apps/web/test/e2e/dashboard.spec.ts`
  (the theme test switches the theme through the account menu, because the sidebar toggle goes)

**Interfaces:**

- Consumes: `navigationEntries` (Task 7), `useOrganizations()`, `useUserSession()`, `CzMenu`
  (`side: 'top'`), `CzCountBadge`, `CzAvatar`.
- Produces:

```ts
/**
 * Asks `organizationRoles` from `@code-zero/auth/access` (browser-safe by design) whether any role
 * in the comma list grants `policy: write`, as the server's `roleGrants` does. Never role names.
 */
export function managesOrganization(role: string | null): boolean;
export function useActiveMember(): ComputedRef<{ role: string | null; manages: boolean }>;
// AccountMenu items, in order (spec: "organization switcher, User settings, theme, language,
// Sign out"): one `action` per Organization (the active one marked), separator,
// `link` User settings → /settings/profile, `action` theme (switches to the other scheme),
// one `action` per other locale (its own name, for example `Italiano`), separator, `action` Sign out
```

Sidebar layout (spec "Shell"): 208 px (`md:w-52`), collapsible to 64 px as today; entries from
`navigationEntries`; foot: an `Organization` link to `/organization/general` with the active
Organization name, then the avatar row (name, then `role · Organization`) that opens the menu
upward. The System and Build blocks, the language select and the theme toggle leave the sidebar;
the menu and Preferences (Task 10) take them over, and `BuildEnvironment` moves to Preferences.

- [ ] **Step 1: Write the failing tests.** `roles.test.ts`: `managesOrganization('owner')`,
      `('admin')` and `('member,owner')` are true; `('member')`, `('')` and `(null)` are false.
      `AccountMenu.spec.ts` (mock `useUserSession` and `useOrganizations`):

```ts
it('opens upward with the Organizations, User settings and Sign out', async () => {
  const wrapper = await mountSuspended(AppAccountMenu);
  await wrapper.find('button').trigger('click');
  expect(menuLabels()).toEqual(['Acme', 'Northwind', 'User settings', 'Dark theme', 'Italiano', 'Sign out']);
});
it('switches the active Organization and drops the previous rows at once', ...); // setActive('org_b') once; the org_a row is gone before the org_b answer resolves
it('switches the language from its entry', ...); // setLocale('it')
it('shows the role and the Organization under the name', ...); // text 'owner · Acme'
```

- [ ] **Step 2: Run them.** `--project unit modules/organizations/utils/roles.test.ts` and
      `--project nuxt test/nuxt/components/AccountMenu.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Port `menu.png`: the avatar row is the `CzMenu` trigger.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): rebuild the sidebar and the account menu`

### Task 9: Routes, top bar and shortcuts

**Files:**

- Create: `apps/web/modules/shared/components/app/LiveIndicator.vue`,
  `apps/web/app/pages/(dashboard)/organization.vue`, `apps/web/app/pages/(dashboard)/organization/{general,members,deployment}.vue`
- Delete: `apps/web/app/pages/(dashboard)/settings.vue`, `apps/web/app/pages/(organizations)/organizations/index.vue`
- Modify: `apps/web/modules/shared/components/app/Navbar.vue`, `apps/web/modules/shared/composables/useAppShortcuts.ts`,
  `apps/web/modules/shared/components/app/ShortcutsDialog.vue`, `apps/web/nuxt.config.ts` (`routeRules`),
  `apps/web/test/nuxt/components/ShortcutsDialog.spec.ts`, `apps/web/test/nuxt/pages/settings.spec.ts`
  (moves to `organization-deployment.spec.ts`), `apps/docs/content/1.guide/13.frontend.md`,
  `16.deployment.md` (it names `/settings`), `README.md`, and every other hit of `rg` for the moved
  routes over the four docs files (Global Constraints)
- Create: `apps/web/test/e2e/shell.spec.ts`, `apps/web/test/nuxt/components/LiveIndicator.spec.ts`

**Interfaces:**

- Produces: routes `/organization` (redirects to `/organization/general`),
  `/organization/general`, `/organization/members` (today's Organizations page content),
  `/organization/deployment` (today's Settings page content). Until Task 10, `/settings` redirects
  to `/organization/deployment` and `G S` opens `/organization/deployment`, so `G S` keeps opening
  the page it opens today. Task 10 creates `/settings/profile` and moves both there.
  `APP_SHORTCUTS` gains `G I` → `/`, `G L` → `/audit`, `G O` → `/organization`; `G C` keeps `/`
  and `G A` keeps `/audit`. Labels use glossary terms. `<AppLiveIndicator :state="live" />` shows
  `Live` with a dot or `Stale`; `connecting` renders no label until the first message, so a page
  load never flashes `Stale`.

- [ ] **Step 1: Write the failing tests.** `ShortcutsDialog.spec.ts`: the sheet lists
      `g i Inbox`, `g l Audit log`, `g o Organization` and no `Control`. `shell.spec.ts`:

```ts
for (const path of ['/', '/audit', '/organization/general', '/organization/members',
  '/organization/deployment']) { // Task 10 adds '/settings/profile'
  test(`sends a guest from ${path} to the sign-in page`, async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await goto(path, { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/login/);
  });
}
test('opens Inbox with g then i and Audit log with g then l', ...);
test('opens the drawer on a phone and reaches every entry', ...); // 390×844, 44 px targets
```

`LiveIndicator.spec.ts`: `live` shows `Live`, `stale` shows `Stale`, `connecting` shows no label.

- [ ] **Step 2: Run them.** `--project nuxt test/nuxt/components/ShortcutsDialog.spec.ts`,
      `--project nuxt test/nuxt/components/LiveIndicator.spec.ts` and the e2e command for
      `test/e2e/shell.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The section pages wrap today's components unchanged; PR 6 rebuilds
      them. `organization.vue` holds a `CzTabs` section nav and `<NuxtPage />`.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): move pages under Organization and add shortcuts`

### Task 10: User settings overlay

**Files:**

- Create: `apps/web/modules/account/index.ts` (components prefix `Account`),
  `apps/web/modules/account/components/{Profile,Security,Sessions,Preferences}.vue`,
  `apps/web/app/pages/(dashboard)/settings/[section].vue`, `apps/web/test/nuxt/pages/user-settings.spec.ts`
- Modify: `apps/web/modules/shared/utils/navigation.ts` (+ test), `apps/web/nuxt.config.ts`
  (`/settings` now redirects to `/settings/profile`; `/settings/**` rule),
  `apps/web/modules/shared/composables/useAppShortcuts.ts` (`G S` → `/settings/profile`),
  `apps/web/test/e2e/shell.spec.ts` (`/settings/profile` joins the guest redirect paths),
  `packages/i18n/locales/{en,it}/auth.json`, and every hit of `rg "/settings"` over the four docs
  files (Global Constraints)
- Keep: `apps/web/modules/shared/components/{LocaleSwitcher,ColorModeToggle}.vue`.
  `apps/web/app/layouts/auth.vue` uses both until Task 32, which deletes them and their specs.

**Interfaces:**

- Produces:

```ts
export const userSettingsSections: readonly ['profile', 'security', 'sessions', 'preferences'];
export type UserSettingsSection = (typeof userSettingsSections)[number];
export function parseUserSettingsSection(value: unknown): UserSettingsSection | null; // null → 404
/** Where Esc and the close button go: the page the overlay opened over, else the Inbox. */
export function overlayReturnPath(state: { back?: unknown } | null): string;
```

Sections: Profile (name through `authClient.updateUser`; email read-only), Security (change
password; two-factor enable and disable only when `capabilities.twoFactor`), Sessions
(`listSessions`, revoke one, revoke the others), Preferences (theme `CzSelect` system, light, dark;
language `CzSelect`; `BuildEnvironment`).

- [ ] **Step 1: Write the failing tests.** `navigation.test.ts`:
      `overlayReturnPath({ back: '/audit' })` is `/audit`; `overlayReturnPath(null)`,
      `({ back: 'https://evil.test/' })` and `({ back: '//evil.test' })` are `/`.
      `parseUserSettingsSection('sessions')` is `sessions`; `('billing')` is `null`.
      `user-settings.spec.ts`:

```ts
it('opens the requested section in a full-screen overlay', ...); // role dialog named 'User settings', tab 'Sessions' selected
it('changes the URL when another section is chosen', ...);      // router.push('/settings/security')
it('closes with Esc to the page it opened over', ...);          // history.state.back '/audit' → '/audit'
it('hides two-factor when the deployment turns it off', ...);
it('revokes another session and keeps the current one', ...);  // revokeSession called with the other token
```

- [ ] **Step 2: Run them.** The unit and Nuxt commands for both files. Expected: FAIL.
- [ ] **Step 3: Implement.** The page renders `CzScreenOverlay` open, `CzTabs` for the sections and
      one `Account*` component. `useEventListener('keydown')` is not needed: Reka closes on Esc and
      `update:open` false navigates to `overlayReturnPath(window.history.state)`.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): add the user settings overlay`

### Task 11: Copy sweep and pull request 2

- [ ] **Step 1:** `rg -n -i "control plane|\boperator\b|\bboard\b|piano di controllo|operatore|bacheca" packages/i18n/locales/{en,it}/{dashboard,common,auth,organizations}.json`.
      `\bboard\b` keeps "Dashboard", the glossary product name, out of the hits. Expected: no
      hit where a term names the Dashboard or the home. `operator` stays where it names something
      else, such as an operator token. Fix each naming hit with the glossary term in both
      locales; update `test/e2e/dashboard.spec.ts` (heading `Inbox`, not `Control Plane`).
- [ ] **Step 2:** `aube run i18n:report` and `aube run i18n:check --filter=@code-zero/i18n`. Expected: clean.
- [ ] **Step 3:** Delete the shortcuts no page uses (Global Constraints rule).
- [ ] **Step 4:** After screenshots with the Task 0 command, routes
      `/,/audit,/organization/deployment,/organization/members,/settings/profile`.
- [ ] **Step 5:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-installations` with the `pr` skill and a PR Lens diagram.
      Commit for Steps 1 and 3: `refactor(dashboard): use the glossary terms in the shell`.

---

## Pull request 3: Inbox (`feat/dashboard-inbox`)

Create with `wt switch --create feat/dashboard-inbox --base origin/feat/dashboard-shell`.

### Task 0: Before screenshots

- [ ] **Step 1:** The PR 2 capture command with `EVIDENCE_ROUTES=/` for scenarios `busy` and `empty`.

### Task 12: Task view derivations

**Files:**

- Create: `apps/web/modules/dashboard/utils/task-view.ts`, `apps/web/modules/dashboard/utils/task-view.test.ts`

**Interfaces:**

- Consumes: `DashboardTask`, `Finding`, `CheckResult`, `TaskSubject` (2A).
- Produces:

```ts
/** `needs-human` without an Approval, oldest `updatedAt` first. */
export function inboxTasks(tasks: readonly DashboardTask[]): DashboardTask[];
/** Newest `updatedAt` first, at most `limit` (the Inbox passes 20). */
export function recentTasks(tasks: readonly DashboardTask[], limit: number): DashboardTask[];
/**
 * Mirrors `checkOutcome` from @code-zero/shared: exit code 0 passes. Only for overview rows:
 * `DashboardTask` Checks carry no outcome. `tasks.get` answers `TaskDetailCheck.outcome`; use that.
 */
export function checkPassed(check: Pick<CheckResult, 'exitCode'>): boolean;
/** Counts `outcome` when the server sent it (`TaskDetailCheck`), else `checkPassed`. */
export function checkTally(
  checks: readonly (CheckResult & { readonly outcome?: 'pass' | 'fail' })[],
): { passed: number; failed: number } | null; // null: no Check
export function findingTally(
  findings: readonly Finding[],
): Record<'accepted' | 'rejected' | 'inconclusive', number>;
// No lead Finding helper: the inspector and the Task page lead with `detail.primaryFindingId`.
/** `#482 Refresh tokens…` from a pull request, `issue #12 …` from an issue, null without a subject. */
export function subjectLine(
  subject: TaskSubject | undefined,
): { kind: 'pull-request' | 'issue'; number: number; title: string | null } | null;
/** Tokens and spend of Tasks created on the viewer's local day of `now`. */
export function todayUsage(
  tasks: readonly DashboardTask[],
  now: Date,
): { tokens: number; costUsd: number };
```

- [ ] **Step 1: Write the failing tests:**

```ts
it('lists the Tasks that need a decision, oldest first', () => {
  const tasks = [waiting('b', '10:05'), waiting('a', '10:01'), decided('c'), running('d')];
  expect(inboxTasks(tasks).map((t) => t.id)).toEqual(['a', 'b']);
});
it('keeps 20 recent Tasks, newest first', ...);
it('counts passed and failed Checks and says when there is none', () => {
  expect(checkTally([check(0), check(1), check(124)])).toEqual({ passed: 1, failed: 2 });
  expect(checkTally([])).toBeNull();
});
it('counts the outcome the server decided when a Check carries one', ...); // exitCode 1, outcome 'pass' → passed 1
it('tallies Findings by verdict', ...);
it('describes a pull request, an issue and no subject', ...);
it('adds only Tasks created today', () => {
  expect(todayUsage([usedAt('2026-12-03T08:00', 1000, 0.5), usedAt('2026-12-02T23:00', 9, 9)], new Date('2026-12-03T12:00')))
    .toEqual({ tokens: 1000, costUsd: 0.5 });
});
it('reads a legacy Task without result, subject or mode', ...); // no throw, null subject, null tally
```

- [ ] **Step 2: Run them.** `--project unit modules/dashboard/utils/task-view.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions in `task-view.ts`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): derive the Inbox from the overview`

### Task 13: Decision view and inspector

**Files:**

- Create: `apps/web/modules/dashboard/utils/decision.ts`, `apps/web/modules/dashboard/utils/decision.test.ts`,
  `apps/web/modules/dashboard/composables/useTaskDecision.ts`
- Modify: `apps/web/modules/dashboard/components/task/Inspector.vue` (rewrite),
  `apps/web/test/nuxt/components/TaskInspector.spec.ts` (rewrite), `packages/i18n/locales/{en,it}/dashboard.json`

**Interfaces:**

- Consumes: `TaskDetail` (with `primaryFindingId` and `TaskDetailCheck.outcome`), `DecisionAccess`,
  `DecisionRefusal`, `TaskApproval` (2A), `tasks.get`, `approvals.decide`.
- Produces:

```ts
export type DecisionView =
  | { readonly _tag: 'Open' }
  | { readonly _tag: 'Recorded'; readonly approval: TaskApproval }
  | { readonly _tag: 'Disabled'; readonly reasonKey: string } // i18n key per DecisionRefusal
  | { readonly _tag: 'None' }; // not awaiting review and no approval: no bar
/**
 * Reads the whole detail, because `decisionAccess` checks authority before the Approval: a
 * `member` gets `Closed: role` on a decided Task, and the spec asks for the recorded Approval.
 * Order: `approval` present → Recorded; `decision` Open → Open; `status` not `needs-human` → None;
 * else `decision` Closed → Disabled with its reason.
 */
export function decisionView(
  detail: Pick<TaskDetail, 'decision' | 'approval' | 'status'>,
): DecisionView;
export type DecisionFailure =
  | 'forbidden'
  | 'gone'
  | 'not-waiting'
  | 'conflict' // a final Approval, or a lost claim; the refetch tells which
  | 'unavailable' // NOT_IMPLEMENTED: the deployment has no atomic Approval claims
  | 'unknown';
export function decisionFailure(error: unknown): DecisionFailure; // ORPCError code → value
export function useTaskDecision(taskId: MaybeRefOrGetter<string | undefined>): {
  detail: ComputedRef<TaskDetail | undefined>;
  view: ComputedRef<DecisionView>;
  pending: Readonly<Ref<boolean>>;
  failure: Readonly<Ref<DecisionFailure | null>>;
  decide(input: { decision: 'approved' | 'rejected'; comment: string }): Promise<void>;
};
// TaskInspector: props { taskId?: string }; emits nothing; reads the overview Task and useTaskDecision
```

`useTaskDecision` refetches `tasks.get` when the overview's `updatedAt` of that Task changes and
after every `decide`, success or failure. After a `conflict`, the refetch decides what shows: a
recorded Approval shows with no error; a Task still `Open` shows "Another decision is in progress.
Try again." and enables the controls again. `unavailable` shows its own sentence. The comment
field has `maxlength="2000"`, the server's limit.

- [ ] **Step 1: Write the failing tests.** `decision.test.ts`:

| `decision`                                          | `approval` | `status`      | `decisionView`                               |
| --------------------------------------------------- | ---------- | ------------- | -------------------------------------------- |
| `{ _tag: 'Open' }`                                  | none       | `needs-human` | `{ _tag: 'Open' }`                           |
| `{ _tag: 'Decided', approval }`                     | present    | `needs-human` | `{ _tag: 'Recorded', approval }`             |
| `{ _tag: 'Closed', reason: 'role' }`                | none       | `needs-human` | `Disabled`, `dashboard.decision.closed.role` |
| `{ _tag: 'Closed', reason: 'administrators-only' }` | none       | `needs-human` | `Disabled`, `…closed.administratorsOnly`     |
| `{ _tag: 'Closed', reason: 'not-awaiting-review' }` | none       | `completed`   | `{ _tag: 'None' }`                           |
| `{ _tag: 'Closed', reason: 'role' }` (a member)     | present    | `needs-human` | `{ _tag: 'Recorded', approval }`             |
| `{ _tag: 'Closed', reason: 'role' }` (a member)     | none       | `completed`   | `{ _tag: 'None' }`                           |

`decisionFailure`: `CONFLICT` → `conflict`, `NOT_IMPLEMENTED` → `unavailable`,
`PRECONDITION_FAILED` → `not-waiting`, `NOT_FOUND` → `gone`, `FORBIDDEN` → `forbidden`, a
`TypeError` → `unknown`.
`TaskInspector.spec.ts` (mock `$orpc.tasks.get`):

```ts
it('shows state, title, repository, pull request, Mode and the facts grid', ...);
it('leads with the Finding the server names and labels each Check by its outcome', ...); // primaryFindingId first; check.outcome
it('approves with the typed comment', ...);           // approvals.decide({ taskId, decision: 'approved', comment })
it('disables Approve and Reject for a member and says who decides', async () => {
  // tasks.get → decision { _tag: 'Closed', reason: 'role' }
  expect(button('Approve').attributes('disabled')).toBeDefined();
  expect(wrapper.text()).toContain('Owners and admins decide');
  await wrapper.find('form').trigger('submit');
  expect(decide).not.toHaveBeenCalled();
});
it('shows the recorded Approval after a CONFLICT', ...); // decide rejects CONFLICT, refetch → Decided, no error
it('asks to try again after a CONFLICT that recorded nothing', ...); // refetch → Open: sentence shows, controls enabled
it('hides Findings, Checks and summary for a Task with no result', ...);
```

- [ ] **Step 2: Run them.** Unit and Nuxt commands for both files. Expected: FAIL.
- [ ] **Step 3: Implement.** Inspector layout from `v-inbox-strip.png`: 320 px column, foot holds
      `CzTextarea` (comment, `maxlength="2000"`), `CzButton` Reject (`secondary`) and Approve
      (`primary`). The Findings list starts with the Finding whose id is `detail.primaryFindingId`;
      each Check shows `check.outcome`. The `Open Task page` link is added in PR 4. Never render a
      server error message.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): decide from the inspector with the server's access`

### Task 14: Task table, strip and Inbox page

**Files:**

- Modify: `apps/web/modules/dashboard/components/task/Table.vue` (rewrite on `CzDataTable`),
  `apps/web/app/pages/(dashboard)/index.vue`
- Create: `apps/web/modules/dashboard/components/inbox/{Strip,HeaderFacts}.vue`,
  `apps/web/modules/dashboard/composables/useAge.ts`, `apps/web/test/nuxt/components/InboxStrip.spec.ts`,
  `apps/web/test/e2e/inbox.spec.ts`
- Modify: `apps/web/test/nuxt/components/TaskTable.spec.ts`, `packages/i18n/locales/{en,it}/dashboard.json`
- Delete: `apps/web/modules/dashboard/components/{RunnerMetrics.vue,task/Timeline.vue,task/Status.vue}`,
  `apps/web/test/nuxt/components/task-status.spec.ts`

**Interfaces:**

- Consumes: Task 12 functions, `useDashboardOverview`, `TaskInspector` (Task 13), `CzStateLabel`,
  `CzDataTable`.
- Produces:

```ts
// TaskTable: props { tasks: readonly DashboardTask[]; selectedId?: string; label: string };
//   v-model:selected; exposes { focusFilter(): void; orderedIds: string[] }
//   columns: id, repository, pull request, Mode, state, Findings, Checks, updated
// InboxStrip: props { tasks: readonly DashboardTask[] }; emits { review: [id: string] }
export function useAge(): (iso: string) => string; // VueUse formatTimeAgo with i18n messages
```

Spec values: strip rows 36 px; header facts are running and queued counts, `todayUsage` tokens and
spend, `New task`; no waiting Task keeps the strip one row tall with one sentence; the table shows
`recentTasks(tasks, 20)`; `/` focuses the filter; `j`/`k` move the selection; `Review` selects the
Task in the inspector. Phone: one line per row with `CzStateLabel`, repository and age; the
inspector opens as a sheet (`v-inbox-phone.png`, `phone-sheet.png`).

- [ ] **Step 1: Write the failing tests.** `InboxStrip.spec.ts`: three waiting Tasks render three
      rows in `inboxTasks` order with id, repository, `#482`, summary, Check tally and age;
      `Review` emits `review` with the id; zero Tasks render one row with
      `Nothing needs you`. `TaskTable.spec.ts`: a legacy Task renders its row with empty
      pull request and Mode cells (no dash), the filter narrows rows by id and repository.
      `inbox.spec.ts`:

```ts
test('keeps at least 12 Task rows in view at 1440×900', async ({ page, goto }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedDashboard(page, 'busy');
  await goto('/', { waitUntil: 'networkidle' });
  const rows = page.getByRole('table', { name: 'All Tasks' }).getByRole('row');
  const visible = await rows.evaluateAll((elements) => elements.filter((row) => {
    const box = row.getBoundingClientRect();
    return row.querySelector('td') && box.top >= 0 && box.bottom <= window.innerHeight;
  }).length);
  expect(visible).toBeGreaterThanOrEqual(12);
});
test('selects a waiting Task in the inspector from Review', ...);
test('shows one line per Task on a phone', ...); // 390×844: no horizontal scroll, state label visible
```

- [ ] **Step 2: Run them.** Nuxt commands for both specs and the e2e command for `inbox.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Layout from `v-inbox-strip.png`: strip above the table, inspector on
      the right from `xl`. Header title `Inbox` with `AppLiveIndicator`.
- [ ] **Step 4: Run them.** Same commands and `test/e2e/dashboard.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): make the Inbox the home`

### Task 15: Open pull request 3

- [ ] **Step 1:** Delete the shortcuts no page uses. After screenshots, routes `/`, scenarios `busy`
      and `empty`, plus 1440 × 900 dark for `busy`.
- [ ] **Step 2:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-shell` with the `pr` skill.

---

## Pull request 4: Task page (`feat/dashboard-task-page`)

Create with `wt switch --create feat/dashboard-task-page --base origin/feat/dashboard-inbox`.

### Task 0: Before screenshots

- [ ] **Step 1:** Capture `/` (`busy`) with the PR 2 command. `/tasks/<id>` does not exist yet;
      the `before` column says so.

### Task 16: Diff hunks and line numbers

**Files:**

- Modify: `apps/web/package.json` (add `diff`, version 8 or later, which ships its own types)
- Create: `apps/web/modules/dashboard/utils/diff.ts`, `apps/web/modules/dashboard/utils/diff.test.ts`
- Modify: `packages/ui/layer/types.ts`, `packages/ui/layer/components/Diff.vue`,
  `apps/web/test/nuxt/components/cz-data.spec.ts`, `apps/web/dev/pages/design.vue` (one numbered example)

**Interfaces:**

- Consumes: `TaskFileChange`, `FindingLocation` (2A).
- Produces:

```ts
// packages/ui/layer/types.ts: line numbers are optional, so today's callers keep working
export interface DiffLine {
  _tag: 'context' | 'added' | 'removed';
  text: string;
  oldLine?: number;
  newLine?: number;
}
// CzDiff renders a number gutter when any line has a number, and `data-old-line` on each row
// apps/web
export type FileDiffView =
  | {
      readonly _tag: 'Diff';
      readonly path: string;
      readonly added: number;
      readonly removed: number;
      readonly hunks: readonly {
        header: string;
        oldStart: number;
        oldEnd: number;
        lines: DiffLine[];
      }[];
    }
  | { readonly _tag: 'Unavailable'; readonly path: string; readonly reason: string };
export function fileDiff(change: TaskFileChange, context?: number): FileDiffView; // context default 3
/** The hunk whose base range overlaps the Finding's lines; null when the file has none. */
export function hunkFor(
  diffs: readonly FileDiffView[],
  location: FindingLocation | null,
): { path: string; hunk: number; oldLine: number } | null;
```

Assumption, stated in the PR: a Finding's lines refer to the base file (HEAD), because the review
reads the checkout before the fix. `hunkFor` matches on the `old` side.

- [ ] **Step 1: Write the failing tests.** `diff.test.ts`:

```ts
it('numbers both sides of a modified file', () => {
  const view = fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\nc\n', after: 'a\nB\nc\n' });
  expect(view).toMatchObject({ _tag: 'Diff', added: 1, removed: 1 });
  expect(view.hunks[0]?.lines).toEqual([
    { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
    { _tag: 'removed', text: 'b', oldLine: 2 },
    { _tag: 'added', text: 'B', newLine: 2 },
    { _tag: 'context', text: 'c', oldLine: 3, newLine: 3 }]);
});
it('shows an added file as added lines and a deleted file as removed lines', ...);
it('passes an unavailable change through with its reason', ...);
it('finds the hunk that covers a Finding', ...);           // location 115–115 in hunk 0 of src/session.ts
it('finds no hunk for a Finding outside every change', ...); // → null
it('finds no hunk for a Finding without a location', ...); // → null
```

`cz-data.spec.ts`: a `CzDiff` with numbered lines renders the numbers and `data-old-line="2"` on
the removed row; without numbers it renders no gutter.

- [ ] **Step 2: Run them.** Unit command for `diff.test.ts`, Nuxt command for `cz-data.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `fileDiff` uses `structuredPatch` from `diff` and walks each hunk's
      lines to number them; a trailing `\ No newline` marker is dropped.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): split a proposed fix into numbered hunks`

### Task 17: Task page sections

**Files:**

- Create: `apps/web/modules/dashboard/components/task/{Facts,Findings,FileDiff,Checks,Log}.vue`,
  `apps/web/test/nuxt/components/TaskSections.spec.ts`
- Modify: `packages/i18n/locales/{en,it}/dashboard.json`

**Interfaces:**

- Consumes: `fileDiff`, `hunkFor` (Task 16), `findingTally`, `checkTally`, `subjectLine`,
  `useAge` (PR 3), `TaskDetail`, `TaskDetailCheck` (2A).
- Produces:

```ts
// TaskFacts: props { task: TaskDetail }  — id, repository, pull request with author, Mode,
//   attempts, tokens, updated, `View on GitHub`: only for a `PullRequest` subject with
//   `provider: 'github'` and `details` (details.url), and for an `Issue` subject (its url). The
//   spec allows no Forge other than GitHub in the UI. URLs come only from the server (https by
//   contract); the page never builds one.
// TaskFindings: props { findings: readonly Finding[]; primaryId: string | null; selectedId?: string };
//   emits { select: [id: string] } — the Finding whose id is `primaryId` (detail.primaryFindingId) leads
// TaskFileDiff: props { changes: readonly TaskFileChange[]; findings: readonly Finding[]; focus: { path: string; oldLine: number } | null }
//   one CzDiff per file with `+a -r`; a dashed note per Finding without a change, whatever its
//   verdict (spec: "A Finding without a change says so in a dashed note")
// TaskChecks: props { checks: readonly TaskDetailCheck[] } — kind (hidden when null), command,
//   pass or fail from `check.outcome`, duration
// TaskLog: props { events: readonly TaskEvent[]; limit?: number } — time, step, message
```

- [ ] **Step 1: Write the failing tests** in `TaskSections.spec.ts`:

```ts
it('lists each Finding with severity, title, file and line, and verdict', ...); // 'src/auth/session.ts:115'
it('leads with the Finding the server names', ...);         // primaryId of the rejected Finding → it is first
it('emits the Finding a Member selects', ...);
it('scrolls the diff to the row of the focused line', ...); // scrollIntoView spy on [data-old-line="115"]
it('says so when a Finding has no change', ...);            // dashed note for src/config/auth.ts:9, also when inconclusive
it('labels each Check by its outcome and hides an unknown kind', ...);
it('hides the pull request facts for a Task without a subject', ...);
it('links to GitHub only for a GitHub pull request with details or an issue', ...); // gitlab subject → no link
it('renders nothing for a section without data', ...);      // fileChanges [] → no 'Proposed fix' heading
```

- [ ] **Step 2: Run them.** Nuxt command for `TaskSections.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** from `v-task-columns.png`. Scrolling uses `scrollIntoView` on the row
      `TaskFileDiff` finds by `data-old-line` inside its file's figure, after `nextTick`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): show Findings, the fix, Checks and the log`

### Task 18: Decision bar

**Files:**

- Create: `apps/web/modules/dashboard/components/task/DecisionBar.vue`,
  `apps/web/test/nuxt/components/TaskDecisionBar.spec.ts`
- Modify: `packages/i18n/locales/{en,it}/dashboard.json`

**Interfaces:**

- Consumes: `useTaskDecision`, `decisionView` (Task 13), `findingTally`, `checkTally`.
- Produces: `TaskDecisionBar`: props `{ taskId: string }`. Fixed to the bottom while the view is
  `Open` or `Disabled`; `Recorded` shows decision, Member, time and comment; `None` renders nothing.

Copy, from the spec: the result line ("2 Findings accepted, 1 inconclusive. 3 of 3 Checks pass."),
"Your decision goes to the Audit log with your name.", and for `Disabled` the reason
("Owners and admins decide." for `role`; "Only app administrators decide a Task with no
Organization." for `administrators-only`). Italian in the same commit. The result line drops the
Checks sentence when no Check ran: 2A stops an inconclusive Task before any write, so a waiting
Task often has no Checks and no `fileChanges`. Failure copy: `conflict` with a recorded Approval
shows that Approval and no error; `conflict` with the Task still open shows "Another decision is in
progress. Try again." and enables the controls; `unavailable` (`NOT_IMPLEMENTED`) says "This
deployment cannot record decisions yet." The comment field has `maxlength="2000"`.

- [ ] **Step 1: Write the failing tests:**

```ts
it('restates the result before the decision', ...);  // text matches the spec sentence for 2 accepted, 1 inconclusive, 3 of 3
it('leaves out the Checks sentence when no Check ran', ...); // inconclusive, checks [] → no 'Checks pass'
it('approves once and shows the recorded Approval', ...);
it('keeps the controls disabled for a member and never calls decide', ...);
it('shows the recorded Approval to a member after another Member decided', ...); // Closed role + approval → Recorded
it('shows the recorded Approval when the server answers CONFLICT', ...); // refetch → Decided, no error
it('asks to try again when CONFLICT recorded nothing', ...); // refetch → Open, controls enabled
it('says the deployment cannot record decisions on NOT_IMPLEMENTED', ...);
it('offers no undo after a decision', ...);           // no button named Approve, Reject or Undo
it('names the cause when the call fails', ...);       // NOT_FOUND → 'This Task is no longer visible to you.'
```

- [ ] **Step 2: Run them.** Nuxt command. Expected: FAIL.
- [ ] **Step 3: Implement.** `CzTextarea`, `CzButton` Reject and Approve, `CzToast` `ok` after a
      recorded decision.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): decide from the Task page`

### Task 19: The `/tasks/<id>` route

**Files:**

- Create: `apps/web/app/pages/(dashboard)/tasks/[id].vue`, `apps/web/test/e2e/task-page.spec.ts`
- Modify: `apps/web/nuxt.config.ts` (`'/tasks/**'` rule), `apps/web/modules/dashboard/components/task/Inspector.vue`
  (`Open Task page` link), `apps/web/test/e2e/fixtures/dashboard.ts` (`tasks/get` answers),
  `apps/docs/content/1.guide/13.frontend.md`

**Interfaces:**

- Consumes: Tasks 16 to 18, `useTaskDecision`, `AppLiveIndicator`.
- Produces: breadcrumb `Tasks › <id>` (links to `/` until PR 5 adds `/tasks`), title, `CzStateLabel`,
  `TaskFacts`; two columns from `lg` (Findings and fix left, Checks and log right); one column on a
  phone; `TaskDecisionBar`. `tasks.get` answering `undefined` renders the Nuxt 404 page. So does
  `BAD_REQUEST`: `taskIdInput` takes at most 128 characters, so a longer `/tasks/<id>` is refused
  before any read.

- [ ] **Step 1: Write the failing tests** in `task-page.spec.ts`:

```ts
test('opens a Task from the inspector link', ...);
test('sends a guest from /tasks/<id> to the sign-in page', ...);
test('shows the not-found page for a Task the session cannot read', async ({ page, goto }) => {
  await seedDashboard(page, 'busy', { 'tasks/get': undefined });
  const response = await goto('/tasks/cz_other_org', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
test('shows the not-found page for an id longer than 128 characters', ...); // tasks/get answers BAD_REQUEST
test('renders a legacy Task without empty sections', ...);
test('keeps the decision bar reachable on a phone', ...); // 390×844, bar in view, buttons 44 px tall
test('drops the Task after the Organization switch removes it from scope', ...);
```

- [ ] **Step 2: Run them.** E2e command for `task-page.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `tasks.get` runs through `useTaskDecision(route.params.id)`; when it
      answers `undefined` or fails with `BAD_REQUEST`, call `showError({ statusCode: 404 })`. Run
      `rg "/tasks"` over the four docs files (Global Constraints) and update every hit.
- [ ] **Step 4: Run them.** Same command and `inbox.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): add the Task page`

### Task 20: Open pull request 4

- [ ] **Step 1:** Delete the shortcuts no page uses. After screenshots of `/tasks/<busy waiting id>`
      and `/tasks/<legacy id>`.
- [ ] **Step 2:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-inbox` with the `pr` skill. The body states the base-line assumption of Task 16.

---

## Pull request 5: Tasks, Audit log, Repositories (`feat/dashboard-lists`)

Create with `wt switch --create feat/dashboard-lists --base origin/feat/dashboard-task-page`.

### Task 0: Before screenshots

- [ ] **Step 1:** Capture `/audit` with the PR 2 command.

### Task 21: Tasks page

**Files:**

- Create: `apps/web/modules/dashboard/utils/task-filters.ts`, `apps/web/modules/dashboard/utils/task-filters.test.ts`,
  `apps/web/modules/dashboard/components/task/Filters.vue`, `apps/web/app/pages/(dashboard)/tasks/index.vue`,
  `apps/web/test/e2e/tasks.spec.ts`
- Modify: `apps/web/modules/shared/utils/navigation.ts` callers (`pages` gains `tasks`),
  `useAppShortcuts.ts` (`G T`), the Inbox table foot (link `All Tasks` to `/tasks`), the Task page
  breadcrumb, `packages/i18n/locales/{en,it}/dashboard.json`, `apps/web/nuxt.config.ts` (`'/tasks'`
  rule beside `'/tasks/**'`), and every hit of `rg "/tasks|G T"` over the four docs files (Global
  Constraints)

**Interfaces:**

- Consumes: `tasks.list(TaskListWireInput) → TaskPage` (2A Task 14), `TaskTable`.
- Produces:

```ts
/**
 * URL query names: repository, state (repeatable), mode (repeatable), from, to (`YYYY-MM-DD`),
 * after (the cursor string). Invalid values drop out. `from` and `to` become `createdFrom` and
 * `createdTo`: the start and the end of that local day, through `toISOString()`.
 */
export function taskFiltersFromQuery(query: LocationQuery): Omit<TaskListWireInput, 'limit'>;
export function queryFromTaskFilters(filters: Omit<TaskListWireInput, 'limit'>): LocationQueryRaw;
```

Page: the same `TaskTable`, filters for repository (`CzInput`; sent as typed, because the server
matches `owner/repo` ignoring case, else the Task's repository label), state and Mode (`CzCheckbox`
groups; the Mode group offers `observe`, `suggest`, `fix` and `autonomous`), date range (two
`CzInput type="date"`; the URL keeps `YYYY-MM-DD`). 50 rows per page; `Next page` sets `after` to
`nextCursor`; `First page` clears it. A filter change clears `after`.

- [ ] **Step 1: Write the failing tests.** `task-filters.test.ts`:

```ts
it('reads repeated states and Modes from the URL', () => {
  expect(taskFiltersFromQuery({ state: ['needs-human', 'failed'], mode: 'suggest' }))
    .toEqual({ status: ['needs-human', 'failed'], mode: ['suggest'] });
});
it('reads every Mode, fix and autonomous included', ...); // mode: ['fix', 'autonomous']
it('drops unknown states, Modes and malformed dates', ...);
it('drops a range whose start is after its end', ...); // the server refuses it; the page does not send it
it('round-trips filters through the URL', ...);         // compares URL with URL and filters with filters, never ISO strings
```

`tasks.spec.ts`: a filtered URL calls `tasks/list` with those filters (assert the intercepted
request body); `Next page` sends the cursor; a phone shows one line per row; a guest on `/tasks`
goes to the sign-in page.

- [ ] **Step 2: Run them.** Unit and e2e commands. Expected: FAIL.
- [ ] **Step 3: Implement.** The query key includes the parsed filters, so the back button restores
      the page.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): add the Tasks page with filters`

### Task 22: Audit log

**Files:**

- Create: `apps/web/modules/audit/utils/audit-filters.ts`, `apps/web/modules/audit/utils/audit-filters.test.ts`
- Modify: `apps/web/modules/audit/components/Table.vue` (rewrite on `CzDataTable`),
  `apps/web/modules/audit/composables/useAuditLogs.ts` (pass `actor`, `action`),
  `apps/web/modules/audit/composables/useAuditTrail.ts`, `apps/web/app/pages/(dashboard)/audit.vue`,
  `apps/web/test/nuxt/components/AuditTable.spec.ts`, `packages/i18n/locales/{en,it}/dashboard.json`
- Delete: `apps/web/modules/audit/components/{OutcomeBadge,SourceBadge}.vue` if the new table no
  longer uses them

**Interfaces:**

- Consumes: `audit.list({ limit, cursor, actor, action })` (2A Task 15).
- Produces:

```ts
export interface AuditFilters {
  actor?: string;
  action?: string;
}
export function auditFiltersFromQuery(query: LocationQuery): AuditFilters; // trimmed, empty dropped
/** Sign-in records come from Better Auth and have no server filter: keep the ones that match. */
export function matchesAuditFilters(
  row: { actor: string; action: string },
  filters: AuditFilters,
): boolean;
```

Columns: time, actor, action, target, outcome. The admin gate stays: a refused read shows the
existing forbidden state.

- [ ] **Step 1: Write the failing tests.** `audit-filters.test.ts`: `{ actor: ' ops@x ' }` gives
      `{ actor: 'ops@x' }`; `{ action: '' }` gives `{}`; `matchesAuditFilters` is exact on both
      fields. `AuditTable.spec.ts`: the five columns in order; a phone row shows time, action and
      outcome on one line; typing an actor updates `route.query.actor` and calls `audit.list` with
      it.
- [ ] **Step 2: Run them.** Unit and Nuxt commands. Expected: FAIL.
- [ ] **Step 3: Implement.** Filters are two `CzInput` fields in the top bar row, debounced with
      `useDebounceFn` (300 ms), stored in the URL query.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): filter the Audit log by actor and action`

### Task 23: Repositories

**Files:**

- Create: `apps/web/modules/repositories/index.ts` (prefix `Repositories`),
  `apps/web/modules/repositories/utils/rows.ts`, `apps/web/modules/repositories/utils/rows.test.ts`,
  `apps/web/modules/repositories/components/{Table,Chooser}.vue`,
  `apps/web/app/pages/(dashboard)/repositories.vue`, `apps/web/test/nuxt/components/RepositoriesChooser.spec.ts`,
  `apps/web/test/e2e/repositories.spec.ts`
- Modify: navigation `pages` gains `repositories` and its count, `useAppShortcuts.ts` (`G R`),
  `apps/web/nuxt.config.ts`, `packages/i18n/locales/{en,it}/organizations.json`, and every hit of
  `rg "/repositories|G R"` over the four docs files (Global Constraints)

**Interfaces:**

- Consumes: `organizationRepositories.list` (any Member), `.select`, `.remove`, `.setMode` (2A
  Task 16), `installations.list`, `installations.repositories` (owner and admin only: it uses
  `manager()`), `DashboardCapabilities.installations` (Task 2), `useActiveMember` (Task 8).
- Produces:

```ts
export interface RepositoryRow {
  id: string;
  name: string;
  mode: 'observe' | 'suggest';
  lastTask: { id: string; updatedAt: string } | null;
  tasksThisWeek: number;
  installation: 'active' | 'suspended' | 'missing';
}
/**
 * Tasks match a repository by `subject.owner/subject.repo`, ignoring case as the server does; a
 * Task without a subject matches none.
 */
export function repositoryRows(input: {
  repositories: readonly SelectedRepositoryView[];
  installations: readonly InstallationView[];
  tasks: readonly DashboardTask[];
  now: Date;
}): RepositoryRow[];
// RepositoriesChooser: props { organizationId: string; installationId?: string }; v-model:open;
//   emits { chosen: [count: number] } — lists installations.repositories, preselects the chosen ones,
//   saves through organizationRepositories.select with Mode 'observe' for new ones. It mounts and
//   loads only for a manager (`useActiveMember().manages`).
```

Page states: no installation service → `CzEmptyState` "Connect a repository through the CLI or the
configuration." with a link to the docs page; service but no repository → `CzEmptyState` with a link
to `/` (the checklist); rows otherwise. Mode change and remove are disabled for a non-manager, with
the reason. Remove asks in a `CzDialog`. A `member` sees the chosen repositories from
`organizationRepositories.list` only; `installations.repositories` and the chooser never load for
a member, and `Choose repositories` is disabled with the reason. The page reads no
`?installation=` query: Organization › Installations opens the chooser directly (Task 27), and
the onboarding checklist reads the query on `/` (Task 31).

- [ ] **Step 1: Write the failing tests.** `rows.test.ts`:

```ts
it('joins each repository with its last Task and this week’s count', ...);
it('marks a repository whose Installation is suspended or gone', ...);
it('counts no Task without a subject', ...);
it('matches a Task whose owner and repository differ only in case', ...); // Acme/App ↔ acme/app
it('counts only Tasks of the last 7 days', ...);
```

`RepositoriesChooser.spec.ts`: it lists what the Installation can see, saves the ticked ones with
Mode `observe`, and shows `BAD_GATEWAY` as "GitHub could not be reached." `repositories.spec.ts`:
the Mode select calls `organizationRepositories/setMode`; a member sees the controls disabled and
the page never calls `installations/repositories`; with
`installations: false` in `/api/capabilities` the page shows the CLI path and never calls
`organizationRepositories/list`; a guest on `/repositories` goes to the sign-in page.

- [ ] **Step 2: Run them.** Unit, Nuxt and e2e commands. Expected: FAIL.
- [ ] **Step 3: Implement.** The repository count in the sidebar comes from the same
      `organizationRepositories.list` query; `null` when the capability is off.
- [ ] **Step 4: Run them.** Same commands. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): add the Repositories page`

### Task 24: Open pull request 5

- [ ] **Step 1:** Delete the shortcuts no page uses. After screenshots of `/tasks`,
      `/tasks?state=needs-human`, `/audit`, `/repositories`.
- [ ] **Step 2:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-task-page` with the `pr` skill and a PR Lens diagram.

---

## Pull request 6: Organization (`feat/dashboard-organization`)

Create with `wt switch --create feat/dashboard-organization --base origin/feat/dashboard-lists`.

### Task 0: Before screenshots

- [ ] **Step 1:** Capture `/organization/general`, `/organization/members`, `/organization/deployment`.

### Task 25: Sections and Billing on the development server

**Files:**

- Modify: `apps/web/config/design-route.ts`, `apps/web/test/unit/design-route.test.ts`,
  `apps/web/nuxt.config.ts` (`pages:extend` pushes the child into the `organization` route),
  `apps/web/app/pages/(dashboard)/organization.vue`, and every hit of `rg "/organization"` over the
  four docs files (Global Constraints)
- Create: `apps/web/dev/pages/billing.vue`, `apps/web/modules/organizations/utils/sections.ts`,
  `apps/web/modules/organizations/utils/sections.test.ts`

**Interfaces:**

- Produces:

```ts
// config/design-route.ts
export function organizationDevRoutes(dev: boolean): NuxtPage[]; // [] in production; child 'billing' in dev
// modules/organizations/utils/sections.ts
export type OrganizationSection =
  'general' | 'members' | 'installations' | 'deployment' | 'billing';
export function organizationSections(input: {
  dev: boolean;
  installations: boolean;
  deploymentAdmin: boolean;
}): OrganizationSection[];
```

Billing shows the Plan name of the Organization only if the runtime records one; otherwise it says
that billing does not exist yet and that the section shows only on the development server. No
price, no payment control.

- [ ] **Step 1: Write the failing tests.** `design-route.test.ts`: `organizationDevRoutes(false)` is
      `[]`; `organizationDevRoutes(true)[0]?.path` is `billing`. `sections.test.ts`: production
      without the service and not an admin gives `['general', 'members']`; the development server
      with both gives all five, `billing` last.
- [ ] **Step 2: Run them.** Unit commands. Expected: FAIL.
- [ ] **Step 3: Implement.** `organization.vue` renders `CzTabs` from `organizationSections` with
      `import.meta.dev`, the capability and the deployment-settings admin flag the Deployment page
      reads today.
- [ ] **Step 4: Run them.** Same commands, then the e2e build (Global Constraints) and confirm
      `/organization/billing` answers 404 on `(cd apps/web && aube exec nuxt preview)`. Expected:
      PASS and 404.
- [ ] **Step 5: Commit.** `feat(dashboard): add Organization sections and dev-only Billing`

### Task 26: General and Members

**Files:**

- Create: `apps/web/modules/organizations/components/General.vue`, `apps/web/test/nuxt/components/OrganizationGeneral.spec.ts`
- Modify: `apps/web/modules/organizations/components/{MemberList,InviteForm}.vue`,
  `apps/web/modules/organizations/composables/useOrganizations.ts`,
  `apps/web/app/pages/(dashboard)/organization/{general,members}.vue`,
  `apps/web/test/nuxt/pages/invite.spec.ts` if the form moves, `packages/i18n/locales/{en,it}/organizations.json`

**Interfaces:**

- Produces: `useOrganizations()` gains `update(input: { name: string; slug: string })`,
  `updateMemberRole(memberId: string, role: OrganizationRole)`, `invitations`,
  `cancelInvitation(id: string)`, each through the Better Auth organization client and `run()`.

- [ ] **Step 1: Write the failing tests.** General: saving calls `update` with the trimmed name and
      slug; a slug with a space shows a `CzField` error and no call; a `member` sees read-only
      fields. Members: the list shows name, email and role; an owner changes a role with
      `CzSelect`; a `member` sees no role control; pending Invitations list with a cancel action.
- [ ] **Step 2: Run them.** Nuxt command. Expected: FAIL.
- [ ] **Step 3: Implement** on `CzField`, `CzInput`, `CzSelect`, `CzDataTable`, `CzButton`,
      `CzDialog` (remove confirmation).
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): rebuild Organization General and Members`

### Task 27: Installations

**Files:**

- Create: `apps/web/modules/organizations/components/Installations.vue`,
  `apps/web/app/pages/(dashboard)/organization/installations.vue`,
  `apps/web/test/nuxt/components/OrganizationInstallations.spec.ts`
- Modify: `packages/i18n/locales/{en,it}/organizations.json`

**Interfaces:**

- Consumes: `installations.list`, `installations.start`, `installations.repositories` (owner and
  admin only), `organizationRepositories.list` (any Member), `RepositoriesChooser` (Task 23),
  `useActiveMember`.
- Produces: one row per Installation: account, `active` or `suspended`, the repositories (count,
  expandable list), `Choose repositories`. For a manager the list is what the Installation grants;
  `Choose repositories` opens `RepositoriesChooser` for that Installation directly. For a `member`
  the list and the count are the chosen repositories of that Installation, from
  `organizationRepositories.list`; `Choose repositories` is disabled with the reason.
  `Install the GitHub App` calls `installations.start` and `navigateTo(url, { external: true })`.

- [ ] **Step 1: Write the failing tests.** Rows show account and status; `Install the GitHub App`
      navigates to the URL `start` returns; a member sees the button disabled with "Ask an owner or
      admin to install the GitHub App"; a member sees the chosen repositories and never calls
      `installations.repositories`; `Choose repositories` opens the chooser for a manager; without
      the capability the section is absent from the tabs (Task 25) and the route shows the CLI
      path.
- [ ] **Step 2: Run them.** Nuxt command. Expected: FAIL.
- [ ] **Step 3: Implement** on `CzDataTable` and `CzButton`. For a manager the granted repositories
      load on expand through `installations.repositories`, one query per Installation.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): show Installations under Organization`

### Task 28: Deployment on `Cz*`

**Files:**

- Modify: `apps/web/modules/settings/components/*.vue`, `apps/web/app/pages/(dashboard)/organization/deployment.vue`,
  `apps/web/test/nuxt/pages/organization-deployment.spec.ts`, `apps/web/test/nuxt/components/SettingsForm.spec.ts`

**Interfaces:**

- Consumes: the existing `useSettings`, `useSettingsForm` and form utils, unchanged.
- Produces: the same Deployment page on `CzField`, `CzInput`, `CzSelect`, `CzSwitch`, `CzButton`;
  `chip` replaced by plain `mono` text for Mode and source values.

- [ ] **Step 1: Write the failing tests.** Update `SettingsForm.spec.ts` to find each control
      through the `for` of its `CzField` label, so the test asserts what a person reads; the save
      flow and its errors stay as today.
- [ ] **Step 2: Run them.** Nuxt command. Expected: FAIL on the new lookups.
- [ ] **Step 3: Implement.** Then `rg -n "\bchip\b" apps/web` and delete `chip` (Global Constraints rule).
- [ ] **Step 4: Run them.** Same command and `test/unit/uno-shortcuts.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `refactor(dashboard): move Deployment settings onto Cz components`

### Task 29: Open pull request 6

- [ ] **Step 1:** After screenshots of the four sections, plus `/organization/billing` on
      `aube run dev` (state it is development only).
- [ ] **Step 2:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-lists` with the `pr` skill.

---

## Pull request 7: Onboarding (`feat/dashboard-onboarding`)

Create with `wt switch --create feat/dashboard-onboarding --base origin/feat/dashboard-organization`.

### Task 0: Before screenshots

- [ ] **Step 1:** Capture `/` with scenario `empty`, and `/login`, `/signup`, `/two-factor`,
      `/invite`, `/device` signed out.

### Task 30: Onboarding steps

**Files:**

- Create: `apps/web/modules/onboarding/utils/steps.ts`, `apps/web/modules/onboarding/utils/steps.test.ts`

**Interfaces:**

- Produces:

```ts
export type StepState = 'done' | 'current' | 'waiting';
export type Onboarding =
  | { readonly _tag: 'Hidden' } // the Organization has a Task
  | { readonly _tag: 'SelfHosted' } // no installation service: one step
  | {
      readonly _tag: 'Checklist';
      readonly done: number;
      readonly readOnly: boolean;
      readonly steps: readonly [
        { key: 'install'; state: StepState },
        { key: 'choose'; state: StepState },
        { key: 'wait'; state: StepState },
      ];
    };
export function onboarding(input: {
  installationService: boolean;
  installations: number;
  repositories: number;
  tasks: number;
  manages: boolean;
}): Onboarding;
```

- [ ] **Step 1: Write the failing tests:**

```ts
it('starts at the install step', () => {
  expect(onboarding({ installationService: true, installations: 0, repositories: 0, tasks: 0, manages: true }))
    .toEqual({ _tag: 'Checklist', done: 0, readOnly: false, steps: [
      { key: 'install', state: 'current' }, { key: 'choose', state: 'waiting' }, { key: 'wait', state: 'waiting' }] });
});
it('moves to choosing once an Installation exists', ...);  // done 1, choose current
it('waits for the first Task once a repository is chosen', ...); // done 2, wait current
it('hides the checklist once a Task exists', ...);          // { _tag: 'Hidden' }
it('shows the steps read-only to a member', ...);           // readOnly true
it('shows one step on a deployment without the installation service', ...); // SelfHosted
```

- [ ] **Step 2: Run them.** Unit command. Expected: FAIL.
- [ ] **Step 3: Implement** in `steps.ts`. No stored progress.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): derive the onboarding steps from data`

### Task 31: Checklist in the empty Inbox

**Files:**

- Create: `apps/web/modules/dashboard/components/inbox/Checklist.vue`,
  `apps/web/test/nuxt/components/InboxChecklist.spec.ts`, `apps/web/test/e2e/onboarding.spec.ts`
- Modify: `apps/web/app/pages/(dashboard)/index.vue`, `apps/web/test/e2e/fixtures/dashboard.ts`
  (answers for `installations/list` and `organizationRepositories/list`),
  `packages/i18n/locales/{en,it}/dashboard.json`

**Interfaces:**

- Consumes: `onboarding` (Task 30), `installations.start`, `RepositoriesChooser` (Task 23),
  `useActiveMember`, `DashboardCapabilities.installations`.
- Produces: `InboxChecklist` replaces the strip when `onboarding()` is `Checklist` or `SelfHosted`.
  The table below stays.

Copy, from the spec and `v-empty-checklist.png`: "Nothing needs you yet. Set up <Organization> in 3
steps.", "<n> of 3 done", step titles "Install the GitHub App", "Choose repositories", "Wait for
the first Task"; step 2 says new repositories start in Mode `observe`; step 3 says "Tasks start
once a runner is connected." with a link to the deployment guide (`/guide/deployment`), and never
promises that a Task will appear; read-only: "Ask an owner or admin to install the GitHub App";
self-hosted: "Connect a repository through the CLI or the configuration." with a link to the docs
page.

Step 3 on the managed cloud is out of 2B's scope (pre-flight F10). The webhook refuses every
delivery without `CODE_ZERO_CHECKOUT_PATH`, so the managed cloud runs no Task after a pull request
today; giving it a checkout is runtime work. The anti-goal forbids a screen that claims a missing
capability, hence the copy above. The plan opens no GitHub issue for it; the pull request 7 body
states the gap.

- [ ] **Step 1: Write the failing tests.** `InboxChecklist.spec.ts`: the current step holds the one
      `primary` button; done steps show a check and no button; a member sees no enabled button and
      the read-only sentence; `SelfHosted` shows one step and the docs link; step 3 shows the
      runner sentence and its docs link, and no text that a Task will appear. `onboarding.spec.ts`:
      scenario `empty` shows `0 of 3 done`; `?installation=42` opens the chooser; after a chosen
      repository the checklist shows `2 of 3 done`; the Dashboard navigation stays usable.
- [ ] **Step 2: Run them.** Nuxt and e2e commands. Expected: FAIL.
- [ ] **Step 3: Implement.** Step 1 calls `installations.start` and navigates externally.
- [ ] **Step 4: Run them.** Same commands and `inbox.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(dashboard): guide a new Organization from the Inbox`

### Task 32: Sign-in, sign-up, two-factor, Invitation and device pages on `Cz*`

The spec's non-goals give these pages "the new layout and copy only". They hold the last uses of
`btn`, `btn-primary`, `btn-link` and `input-field`.

**Files:**

- Modify: `apps/web/app/layouts/auth.vue`, `apps/web/app/pages/(auth)/{login,signup,two-factor}.vue`,
  `apps/web/app/pages/{invite,device}.vue`, `apps/web/modules/shared/components/ErrorPage.vue`,
  `apps/web/modules/dashboard/components/{NewTaskForm,NewTaskDialog}.vue`,
  `apps/web/test/nuxt/pages/{login,signup,two-factor,invite}.spec.ts`, `apps/web/test/e2e/auth.spec.ts`,
  `packages/i18n/locales/{en,it}/auth.json`, `apps/web/uno.config.ts`, `apps/web/test/unit/uno-shortcuts.test.ts`,
  `packages/ui/src/uno.ts` and `packages/ui/src/uno.test.ts` (only per the Global Constraints rule)
- Delete: `apps/web/modules/shared/components/{LocaleSwitcher,ColorModeToggle}.vue` and their specs,
  once `auth.vue` no longer uses them (Task 10 kept them for it)

**Interfaces:**

- Consumes: `CzField`, `CzInput`, `CzButton` (`size: 'md'` on sign-in pages), `CzCheckbox`.
- Produces: no new interface. Copy follows `GLOSSARY.md` ("Invitation", never "invite" as a noun).

- [ ] **Step 1: Write the failing tests.** Update the page specs to find controls by their labels
      and the primary action by its name; keep every existing behaviour assertion.
- [ ] **Step 2: Run them.** Nuxt command for the four page specs. Expected: FAIL on the new lookups.
- [ ] **Step 3: Implement.** Then `rg -n "\b(btn|btn-primary|btn-link|btn-subtle|input-field)\b" apps/web/app apps/web/modules apps/web/dev`.
      Expected: no hit. Delete those shortcuts and their `uno-shortcuts.test.ts` cases.
- [ ] **Step 4: Run them.** Same command, `test/unit/uno-shortcuts.test.ts` and `test/e2e/auth.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `refactor(dashboard): move the sign-in pages onto Cz components`

### Task 33: Open pull request 7

- [ ] **Step 1:** After screenshots with the Task 0 routes, plus `/` with a member scenario.
- [ ] **Step 2:** Run the required checks. Ask the owner, then open the pull request onto
      `feat/dashboard-organization` with the `pr` skill. The body states the managed-cloud gap of
      onboarding step 3 (Task 31).

---

## Spec coverage

| Spec item                                                          | Task                          |
| ------------------------------------------------------------------ | ----------------------------- |
| Plan 2B first PR: connect the installation service                 | 1–4                           |
| Shell: sidebar, counts, foot, avatar menu upward                   | 7, 8                          |
| Shell: top bar, live indicator, `g` shortcuts, `?`, routes         | 9                             |
| User settings overlay, one URL per section, Esc                    | 10                            |
| Inbox: strip, all Tasks table, inspector, header facts, empty      | 12–14                         |
| Task page: facts, Findings, diff per file, Checks, log             | 16, 17, 19                    |
| Decision bar, recorded Approval, no undo, member disabled          | 13, 18                        |
| Tasks page: filters in the URL, cursor, 50 rows                    | 21                            |
| Audit log: columns, server filters, admin gate                     | 22                            |
| Repositories: rows, Mode change, remove, chooser, empty state      | 23                            |
| Organization: General, Members, Installations, Deployment          | 25–28                         |
| Billing on the development server only                             | 25                            |
| Onboarding checklist, data-derived, member read-only, self-hosted  | 30, 31                        |
| Sign-in pages: new layout and copy only                            | 32                            |
| Copy: glossary, no "Control Plane", "operator", "board", en and it | 11 and every task             |
| Phone layout                                                       | 9, 14, 19, 21–23              |
| 12 or more Task rows at 1440 × 900                                 | 14                            |
| Delete `btn`, `input-field`, `chip`                                | 11, 15, 20, 24, 28, 32        |
| Before and after screenshots                                       | 5, every Task 0 and last task |

## Gaps found while planning

Plan 2A interfaces the UI needs but 2A does not provide. 2B works around each one as stated.

1. `checkOutcome` sits in `@code-zero/shared`, whose index imports `node:crypto`, so the browser
   cannot import it. `tasks.get` answers `primaryFindingId` and `checks[].outcome`, so the
   inspector and the Task page derive neither. Overview rows (`DashboardTask`) carry Checks without
   an outcome; for them only, `task-view.ts` mirrors `checkOutcome` in `checkPassed` (Task 12). An
   `outcome` on overview Checks, or a client-safe subpath export, would remove the copy.
2. A Task has no link to its `organization_repository` row. Repositories joins on
   `subject.owner/subject.repo` without case (Task 23), so a Task without a subject counts for no
   repository.
3. `FindingLocation` does not say whether its lines are base or changed lines. 2B assumes base
   lines (Task 16) and states it in PR 4.
4. `DashboardOverview` carries all-time tokens and spend only. The header's "today" figures are
   computed in the browser from the overview's Tasks, by the viewer's local day (Task 12).
5. `DashboardTask` carries no decision access, so the inspector calls `tasks.get` for the selected
   Task (Task 13).
6. `audit.list` filters cover the API records only. The Better Auth sign-in records are filtered in
   the browser, on the rows already loaded (Task 22).
7. `TaskApproval.actor` is a string (an email or a token name), not a Member. The recorded Approval
   shows that string.

Spec gaps, with the call 2B makes:

1. The sign-in, sign-up, two-factor, Invitation and device pages get "the new layout and copy"
   (non-goals) but no build-order item. They hold the last uses of `btn` and `input-field`, so
   Task 32 moves them.
2. "`Choose repositories` opens the existing selection from the Installation": no selection UI
   exists. Task 23 builds `RepositoriesChooser`.
3. "The existing `g` shortcuts stay": `g s` pointed at the Deployment settings that move under
   Organization. Task 9 adds `g o` for Organization and keeps `g s` on the Deployment settings at
   their new route; Task 10 points `g s` at User settings. The shortcut stays; its target moved
   with the page.
4. The GitHub App callback keeps `/onboarding/github/callback` from the 2026-11-08 onboarding
   design, because the App configuration names it.
