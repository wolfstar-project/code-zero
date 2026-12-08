import { resolve } from 'node:path';

import { redactSecrets, secretValuesFromEnvironment } from '@code-zero/shared';
import { providerKinds } from '@code-zero/source-control';
// `openapi(meta)` builds the same metadata plugin `.route()` sugars over (see
// `@orpc/openapi/extensions/route`), but as a real import a bundler can't tree-shake away. The
// prototype-patching `.route()` extension depends on a bare side-effect import surviving whatever
// bundler serves this router — Nitro's production build silently drops it, so procedures would
// build fine but lose all `/api/v1/**` routing at runtime. `.meta(openapi(...))` has no such risk.
import { openapi } from '@orpc/openapi';
import { ORPCError, os } from '@orpc/server';
import { z } from 'zod';

import type { Principal } from '../access.js';
import {
  APPROVAL_FINAL_MESSAGE,
  DECISION_REFUSAL_MESSAGES,
  decisionAccess,
} from '../approval-access.js';
import { auditListInput, type AuditLogStore } from '../audit.js';
import type { TaskStore } from '../control-plane.js';
import { scopedOverview, toDashboardTask, toTaskDetail } from '../dashboard.js';
import { taskFileChanges } from '../file-changes.js';
import type { InstallationService } from '../installations.js';
import {
  approvalInput,
  createTask,
  decideApproval,
  health,
  taskIdInput,
  taskInput,
  type ApprovalOutcome,
} from '../operations.js';
import type { RepositoryAdmin } from '../repositories.js';
import type { DeploymentSettingsAuthority } from '../settings.js';
import {
  mayReadTask,
  resolveTaskScope,
  type MembershipStore,
  type TaskScope,
} from '../task-access.js';
import { pageTasks, taskListInput, type TaskPage } from '../task-query.js';
import type { DashboardTask, TaskDetail } from '../types.js';
import { principalActor } from './actor.js';
import { authMiddleware, type BetterAuthContext } from './auth.js';
import {
  completeInstallation,
  completeInstallationInput,
  installationOrganizationInput,
  installationRepositories,
  installationScopeInput,
  listInstallations,
  listOrganizationRepositories,
  removeOrganizationRepository,
  removeRepositoryInput,
  selectOrganizationRepositories,
  selectRepositoriesInput,
  setOrganizationRepositoryMode,
  setRepositoryModeInput,
  startInstallation,
} from './installations.js';
import { useLogger } from './logging.js';
import {
  deploymentSettingsInput,
  exportSettings,
  organizationInput,
  organizationLimitsInput,
  readOrganizationSettings,
  readSettings,
  taskPolicy,
  updateOrganizationSettings,
  updateSettings,
} from './settings.js';

export interface RpcContext extends BetterAuthContext {
  store: TaskStore;
  /**
   * Whether `tasks.create` may target this checkout path. Fails closed when absent.
   *
   * Allowed to answer asynchronously because the composition root backs it with the deployment's
   * own store rather than a list baked in at boot: an operator adds a repository and the next
   * request honours it, with no restart and no second copy of the allow-list to keep in step.
   */
  mayTargetRepository?: (repository: string) => boolean | Promise<boolean>;
  /**
   * The configured repositories themselves, for `repositories.list`/`.save`/`.remove` to read and
   * write. A separate capability from {@link mayTargetRepository} above: that one only answers
   * "may a run target this checkout", which every unauthenticated `tasks.create` attempt asks, and
   * granting it whatever it needed to check membership would let a non-administrator enumerate
   * every configured repository. Optional for the same reason `auditLog` is: an embedded caller
   * that keeps no repository store should still be able to drive the rest of the router.
   */
  repositories?: RepositoryAdmin;
  /**
   * The durable audit trail, for reading it back.
   *
   * Writing does not go through here: procedures record with `log.audit()`, which lands on the
   * request's wide event and reaches this same store through the evlog drain the composition root
   * installed (`auditLogPlugins`). Optional like the predicate above, because an embedded caller
   * that keeps no trail should still be able to drive the router — `audit.list` reports that it
   * has none rather than inventing an empty one, so a reader cannot mistake "not configured" for
   * "nothing has happened".
   */
  auditLog?: AuditLogStore;
  /**
   * The deployment's settings: what they are, where they come from, and — when the dashboard is
   * their source — where they are saved. Every task `tasks.create` starts is held to them.
   * Optional like the capabilities above: an embedded caller without settings runs every task
   * under the repository's own policy, as before settings existed.
   */
  settings?: DeploymentSettingsAuthority;
  /**
   * Connecting an organization's code: the provider's install flow, what an installation can see,
   * and where the selection is kept. Optional like the capabilities above; `installations.*` and
   * `organizationRepositories.*` report that the deployment has none rather than pretending.
   */
  installations?: InstallationService;
  /**
   * The Organization memberships the store holds, asked before a session reads any Task.
   *
   * Optional, and failing closed when absent: a session that is not an app administrator then
   * reads no Task, whatever Organization it selected. A self-hosted deployment composes none, so
   * there a plain account sees no Task and an app administrator sees the deployment's own.
   */
  memberships?: MembershipStore;
}

/**
 * `repositories.save`'s input. Mirrors `RepositoryInput`, validated at the wire boundary rather
 * than trusted from it: `checkoutPath` is the value `mayTargetRepository` will compare a future
 * `tasks.create` request against verbatim, so an empty or malformed one would silently allow
 * nothing rather than fail the request that configured it.
 */
const repositoryInput = z.object({
  provider: z.enum(providerKinds).optional(),
  owner: z.string().min(1).nullable().optional(),
  name: z.string().min(1).nullable().optional(),
  checkoutPath: z.string().min(1),
  mode: z.enum(['observe', 'suggest']).optional(),
  pollEnabled: z.boolean().optional(),
});

const REPOSITORY_ADMIN_REFUSAL = 'Configuring repositories requires the admin role';

/**
 * Every procedure below requires the app-wide administrator role, the same gate `audit.list` uses.
 * The refusal is audited under `action`, with the repository the call named as its target.
 * A deployment with no repository store is a missing capability, not a refusal, so it is not.
 */
function requireRepositoryAdmin(
  context: RpcContext & { readonly principal: Principal },
  action: string,
  target?: { readonly type: string; readonly id: string },
): RepositoryAdmin {
  if (!context.principal.admin) {
    useLogger().audit.deny(REPOSITORY_ADMIN_REFUSAL, {
      actor: principalActor(context.principal),
      action,
      ...(target === undefined ? {} : { target }),
    });
    throw new ORPCError('FORBIDDEN', { message: REPOSITORY_ADMIN_REFUSAL });
  }
  if (!context.repositories)
    throw new ORPCError('NOT_IMPLEMENTED', {
      message: 'This deployment keeps no repository store',
    });
  return context.repositories;
}

const procedure = os.$context<RpcContext>();

const API_KEY_APPROVAL_REFUSAL = 'An organization API key may not decide approvals';

/** The answer to an unknown Task id, and to one outside the caller's scope: the two look alike. */
const TASK_NOT_FOUND = 'Task not found';

/** The codes `approvals.decide` refuses with, one per kind of refusal. */
type DecisionErrorCode =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'PRECONDITION_FAILED'
  | 'CONFLICT'
  | 'NOT_IMPLEMENTED';

/** Another caller holds the claim and has not written its Approval yet. */
const DECISION_IN_PROGRESS = 'Another decision on this Task is in progress; try again';

/** The store cannot claim atomically, so it refuses rather than risk two Approvals. */
const NO_APPROVAL_CLAIMS =
  'This deployment cannot claim an Approval atomically, so it decides no Task';

/**
 * Every procedure except `health` requires an authenticated principal.
 *
 * A stored task carries the findings, diffs and summaries of a repository that may be private, so
 * reading one is gated like a mutation rather than left open for the dashboard.
 *
 * The identity itself comes from `authMiddleware`, which accepts either a static operator token
 * the transport pre-resolved or a Better Auth dashboard session. Logging it happens here rather
 * than in that middleware so the Better Auth integration stays free of this package's request
 * logger, and so the wide event records how the caller authenticated alongside who they are: the
 * two sources grant different execution modes and are revoked through different channels, so an
 * audit trail carrying only the name could not tell them apart.
 */
const authenticated = procedure.use(authMiddleware).use(({ context, next }) => {
  useLogger().set({ principal: context.principal.name, principalKind: context.principal.kind });
  return next();
});

/**
 * The Tasks the caller may read: the one gate every Task read passes.
 *
 * An operator token reads every Task. A session reads its active Organization's Tasks once the
 * membership store confirms the account still belongs there; an app administrator's session also
 * reads the Tasks with no Organization. An organization API key is refused: it is a credential
 * pasted into one Organization's CI secret, and no caller reads Tasks with one, because
 * `tasks.create` already answers with the finished result. The refusal is audited like a grant.
 */
async function readScope(
  context: { readonly principal: Principal; readonly memberships?: MembershipStore },
  action: string,
  target?: { readonly type: string; readonly id: string },
): Promise<TaskScope> {
  const resolved = await resolveTaskScope(context.principal, context.memberships);
  if (resolved._tag === 'Refused') {
    useLogger().audit.deny(resolved.reason, {
      actor: principalActor(context.principal),
      action,
      ...(target === undefined ? {} : { target }),
    });
    throw new ORPCError('FORBIDDEN', { message: resolved.reason });
  }
  return resolved.scope;
}

export const rpcRouter = {
  health: procedure
    .meta(
      openapi({
        method: 'GET',
        path: '/health',
        tags: ['System'],
        summary: 'Report control-plane health',
      }),
    )
    .handler(() => health()),
  dashboard: {
    overview: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/dashboard',
          tags: ['Dashboard'],
          summary: 'Aggregate task history with queue, approval, and usage counters',
        }),
      )
      .handler(async ({ context }) =>
        scopedOverview(await readScope(context, 'dashboard.read'), await context.store.list()),
      ),
  },
  tasks: {
    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/tasks',
          tags: ['Tasks'],
          summary: 'List task history, newest first, one page at a time',
          description:
            'Answers only the Tasks the caller may read; a filter narrows them and never widens ' +
            'them. `repository` matches `owner/repo` of the pull request or issue, ignoring case, ' +
            'or the label of a Task with neither. `status` and `mode` take one value or several. ' +
            '`mode` is `observe`, `suggest`, `fix` or `autonomous`. `createdFrom` and `createdTo` ' +
            'are inclusive ISO 8601 dates and times with `Z` or an offset, such as ' +
            '`2026-08-09T00:00:00Z`; a date alone is refused. Pass `nextCursor` back as ' +
            '`cursor` for the next page. `limit` is 1 to 100, 50 by default.',
        }),
      )
      .input(taskListInput)
      .handler(async ({ input, context }): Promise<TaskPage> => {
        const scope = await readScope(context, 'task.list');
        const tasks = await context.store.list();
        // The scope applies first, so no filter or cursor can reach a Task the caller may not read.
        const visible = tasks.filter((task) => mayReadTask(scope, task)).map(toDashboardTask);
        return pageTasks(visible, input);
      }),
    get: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/tasks/{id}',
          tags: ['Tasks'],
          summary: 'Get a task by id',
        }),
      )
      .input(z.object({ id: taskIdInput }))
      .handler(async ({ input, context }): Promise<TaskDetail | undefined> => {
        const target = { type: 'task', id: input.id };
        const scope = await readScope(context, 'task.get', target);
        const task = await context.store.get(input.id);
        if (task === undefined) return undefined;
        // A Task outside the scope answers exactly like an unknown id, so a caller cannot probe
        // which ids exist in another Organization. The trail still records the attempt.
        if (!mayReadTask(scope, task)) {
          useLogger().audit.deny('The task is outside the scope this caller may read', {
            actor: principalActor(context.principal),
            action: 'task.get',
            target,
          });
          return undefined;
        }
        return toTaskDetail(task, {
          decision: decisionAccess(scope, task),
          fileChanges: taskFileChanges(task.changedFileSnapshot, secretValuesFromEnvironment()),
        });
      }),
    create: authenticated
      .meta(
        openapi({ method: 'POST', path: '/tasks', tags: ['Tasks'], summary: 'Queue a task run' }),
      )
      .input(taskInput)
      .handler(async ({ input, context }) => {
        // Refusals are audited as deliberately as grants: a token repeatedly reaching for a
        // repository or a mode it was never given is the signal a trail exists to preserve.
        const actor = principalActor(context.principal);
        if (!(await context.mayTargetRepository?.(input.repository))) {
          useLogger().audit.deny('Repository is not allow-listed for task creation', {
            actor,
            action: 'task.create',
            target: { type: 'repository', id: input.repository },
          });
          throw new ORPCError('FORBIDDEN', {
            message: 'Repository is not allow-listed for task creation',
          });
        }
        if (!context.principal.modes.includes(input.mode)) {
          useLogger().audit.deny(
            `Execution mode '${input.mode}' is not granted to this principal`,
            {
              actor,
              action: 'task.create',
              target: { type: 'repository', id: input.repository, mode: input.mode },
            },
          );
          throw new ORPCError('FORBIDDEN', {
            message: `Execution mode '${input.mode}' is not granted to this principal`,
          });
        }
        // A run that throws has still been persisted by `createTask` before it scheduled
        // anything, so returning here without a record would leave a durable task nobody
        // authorised in the trail. The failure is audited under the attempted action, since no
        // task id is in hand to point at once the call rejected.
        // Read after the identity checks above, so a caller with no grant learns nothing about the
        // settings; refusals inside are audited under the same action.
        const policy = await taskPolicy(context, {
          repository: input.repository,
          mode: input.mode,
        });
        let task: Awaited<ReturnType<typeof createTask>>;
        try {
          task = await createTask(input, context.store, undefined, policy);
        } catch (error) {
          useLogger().audit({
            actor,
            action: 'task.create',
            outcome: 'failure',
            reason: redactSecrets(error instanceof Error ? error.message : String(error)),
            target: { type: 'repository', id: input.repository, mode: input.mode },
          });
          throw error;
        }
        useLogger().audit({
          actor,
          action: 'task.created',
          outcome: 'success',
          target: { type: 'task', id: task.id, repository: input.repository, mode: input.mode },
        });
        return task;
      }),
  },
  repositories: {
    /**
     * Every configured repository, for an app-wide administrator.
     *
     * The supported way to see what `tasks.create` will accept: the table starts empty on every
     * deployment, including one upgrading from an environment-variable allow-list, so there is no
     * baked-in list to fall back to reading instead.
     */
    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/repositories',
          tags: ['Repositories'],
          summary: 'List configured repositories',
        }),
      )
      .handler(({ context }) => requireRepositoryAdmin(context, 'repository.list').list()),
    /**
     * Add a repository, or update the one already claiming this checkout path.
     *
     * The supported way to populate the allow-list: nothing else in this deployment can, since the
     * table an upgrade lands with is always empty and a database console is not a control-plane
     * operation this trail can record.
     */
    save: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/repositories',
          tags: ['Repositories'],
          summary: 'Add or update a configured repository',
        }),
      )
      .input(repositoryInput)
      .handler(async ({ input, context }) => {
        // The raw path, as the caller sent it: resolving happens only once the caller may save.
        const repositories = requireRepositoryAdmin(context, 'repository.save', {
          type: 'repository',
          id: input.checkoutPath,
        });
        // Resolved the same way `mayTargetRepository` resolves a future `tasks.create` request
        // (`context.ts`), so `/srv/app` and `/srv/app/../app` are the same stored path rather than
        // an allow-list miss or a duplicate row for the same checkout.
        const record = await repositories.save({
          ...input,
          checkoutPath: resolve(input.checkoutPath),
        });
        useLogger().audit({
          actor: principalActor(context.principal),
          action: 'repository.saved',
          outcome: 'success',
          target: { type: 'repository', id: record.checkoutPath },
        });
        return record;
      }),
    remove: authenticated
      .meta(
        openapi({
          method: 'DELETE',
          path: '/repositories/{id}',
          tags: ['Repositories'],
          summary: 'Remove a configured repository',
        }),
      )
      .input(z.object({ id: z.string().min(1) }))
      .handler(async ({ input, context }) => {
        const repositories = requireRepositoryAdmin(context, 'repository.remove', {
          type: 'repository',
          id: input.id,
        });
        const removed = await repositories.remove(input.id);
        useLogger().audit({
          actor: principalActor(context.principal),
          action: 'repository.removed',
          outcome: removed ? 'success' : 'failure',
          target: { type: 'repository', id: input.id },
        });
        return { removed };
      }),
  },
  audit: {
    /**
     * The audit trail, newest first, for an app-wide administrator.
     *
     * A procedure rather than the Nitro route this used to be: since the router learned to accept
     * a dashboard session, `authenticated` covers the browser as well as an operator token, so the
     * read no longer has to live outside the router to reach the person looking at it. Serving it
     * here also means one authorization rule instead of two — the page and any other client get
     * the same answer, and the trail is documented alongside every other control-plane operation.
     *
     * `admin` rather than a mode grant: reading who did what is not an execution capability, and
     * an operator token is never an administrator (see {@link Principal.admin}).
     */
    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/audit-logs',
          tags: ['Audit'],
          summary: 'Read the append-only audit trail, newest first, one page at a time',
          description:
            'Requires the admin role. `actor` matches the `actor.id` of a record exactly, and ' +
            '`action` matches its `action` exactly. Filters combine with AND. Pass `nextCursor` ' +
            'back as `cursor`, with the same filters, for the next page. `limit` is 1 to 200, ' +
            '50 by default. Sign-in records are not in this trail, so no filter reaches them.',
        }),
      )
      .input(auditListInput)
      .handler(async ({ input, context }) => {
        if (!context.principal.admin) {
          const reason = 'Reading the audit log requires the admin role';
          useLogger().audit.deny(reason, {
            actor: principalActor(context.principal),
            action: 'audit.list',
          });
          throw new ORPCError('FORBIDDEN', { message: reason });
        }
        if (!context.auditLog)
          throw new ORPCError('NOT_IMPLEMENTED', {
            message: 'This deployment keeps no audit log',
          });
        // Spread conditionally rather than passed whole: under `exactOptionalPropertyTypes` an
        // absent input field is `undefined`, which is not the same as the store's "not given".
        return context.auditLog.list({
          ...(input.limit === undefined ? {} : { limit: input.limit }),
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          ...(input.actor === undefined ? {} : { actor: input.actor }),
          ...(input.action === undefined ? {} : { action: input.action }),
        });
      }),
  },
  settings: {
    /**
     * The settings page's read model: the whole document for a self-hosted administrator, service
     * status and limits for a managed-cloud customer.
     */
    get: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/settings',
          tags: ['Settings'],
          summary: 'Read the deployment settings and the status of each service',
        }),
      )
      .handler(({ context }) => readSettings(context)),
    /** Replace the settings. Only where the dashboard is their source, and only for an admin. */
    update: authenticated
      .meta(
        openapi({
          method: 'PUT',
          path: '/settings',
          tags: ['Settings'],
          summary: 'Replace the deployment settings when the dashboard is their source',
        }),
      )
      .input(deploymentSettingsInput)
      .handler(({ input, context }) => updateSettings(context, input)),
    /** The settings as the YAML the deployment file would hold, with no credential in it. */
    export: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/settings/export',
          tags: ['Settings'],
          summary: 'Export the deployment settings as YAML',
        }),
      )
      .handler(({ context }) => exportSettings(context)),
    organization: {
      get: authenticated
        .meta(
          openapi({
            method: 'GET',
            path: '/organizations/{organizationId}/settings',
            tags: ['Settings'],
            summary: "Read an organization's limits on the managed cloud",
          }),
        )
        .input(organizationInput)
        .handler(({ input, context }) => readOrganizationSettings(context, input)),
      update: authenticated
        .meta(
          openapi({
            method: 'PUT',
            path: '/organizations/{organizationId}/settings',
            tags: ['Settings'],
            summary: "Lower an organization's limits below its plan",
          }),
        )
        .input(organizationLimitsInput)
        .handler(({ input, context }) => updateOrganizationSettings(context, input)),
    },
  },
  installations: {
    start: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/organizations/{organizationId}/installations/start',
          tags: ['Installations'],
          summary: 'Start installing the GitHub App for an organization',
        }),
      )
      .input(installationOrganizationInput)
      .handler(({ input, context }) => startInstallation(context, input)),
    complete: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/installations/complete',
          tags: ['Installations'],
          summary: 'Attach the installation the person proved they control',
        }),
      )
      .input(completeInstallationInput)
      .handler(({ input, context }) => completeInstallation(context, input)),
    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/organizations/{organizationId}/installations',
          tags: ['Installations'],
          summary: "List an organization's installations",
        }),
      )
      .input(installationOrganizationInput)
      .handler(({ input, context }) => listInstallations(context, input)),
    repositories: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/organizations/{organizationId}/installations/{installationId}/repositories',
          tags: ['Installations'],
          summary: 'List the repositories an installation can see',
        }),
      )
      .input(installationScopeInput)
      .handler(({ input, context }) => installationRepositories(context, input)),
  },
  organizationRepositories: {
    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/organizations/{organizationId}/repositories',
          tags: ['Installations'],
          summary: "List an organization's selected repositories",
        }),
      )
      .input(installationOrganizationInput)
      .handler(({ input, context }) => listOrganizationRepositories(context, input)),
    select: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/organizations/{organizationId}/repositories',
          tags: ['Installations'],
          summary: 'Select repositories to watch, by provider id',
        }),
      )
      .input(selectRepositoriesInput)
      .handler(({ input, context }) => selectOrganizationRepositories(context, input)),
    remove: authenticated
      .meta(
        openapi({
          method: 'DELETE',
          path: '/organizations/{organizationId}/repositories/{id}',
          tags: ['Installations'],
          summary: 'Stop watching a selected repository',
        }),
      )
      .input(removeRepositoryInput)
      .handler(({ input, context }) => removeOrganizationRepository(context, input)),
    setMode: authenticated
      .meta(
        openapi({
          method: 'PATCH',
          path: '/organizations/{organizationId}/repositories/{id}',
          tags: ['Installations'],
          summary: 'Change the Mode of a selected repository',
          description:
            'Requires the owner or admin role in the organization. `mode` is `observe` or ' +
            '`suggest`. A repository the organization has not selected answers `NOT_FOUND`.',
        }),
      )
      .input(setRepositoryModeInput)
      .handler(({ input, context }) => setOrganizationRepositoryMode(context, input)),
  },
  approvals: {
    decide: authenticated
      .meta(
        openapi({
          method: 'PATCH',
          path: '/tasks/{taskId}/approval',
          tags: ['Approvals'],
          summary: 'Record a human approval decision',
        }),
      )
      .input(approvalInput)
      .handler(async ({ input, context }): Promise<DashboardTask> => {
        const actor = principalActor(context.principal);
        const target = { type: 'task', id: input.taskId, decision: input.decision };
        /** Every refusal is audited under the attempted action before the caller hears it. */
        const refuse = (code: DecisionErrorCode, reason: string): never => {
          useLogger().audit.deny(reason, { actor, action: 'approval.decide', target });
          throw new ORPCError(code, { message: reason });
        };
        // An approval records that a person reviewed the change, and it unblocks writable runs a
        // key could never create. An organization API key is a credential pasted into a CI secret,
        // so it may submit work but not sign off on it, whatever permissions it carries.
        if (context.principal.kind === 'apiKey')
          return refuse('FORBIDDEN', API_KEY_APPROVAL_REFUSAL);
        const scope = await readScope(context, 'approval.decide', target);
        const stored = await context.store.get(input.taskId);
        // A Task outside the scope answers exactly like an unknown id, so a caller cannot probe
        // which ids exist in another Organization.
        if (stored === undefined || !mayReadTask(scope, stored))
          return refuse('NOT_FOUND', TASK_NOT_FOUND);
        const access = decisionAccess(scope, stored);
        if (access._tag === 'Decided') return refuse('CONFLICT', APPROVAL_FINAL_MESSAGE);
        if (access._tag === 'Closed')
          return refuse(
            access.reason === 'not-awaiting-review' ? 'PRECONDITION_FAILED' : 'FORBIDDEN',
            DECISION_REFUSAL_MESSAGES[access.reason],
          );
        let outcome: ApprovalOutcome;
        try {
          outcome = await decideApproval(
            input.taskId,
            input.decision,
            context.principal.name,
            input.comment,
            context.store,
          );
        } catch (error) {
          // A failed write released its claim, so the Task stays decidable. The trail shows the attempt.
          useLogger().audit({
            actor,
            action: 'approval.decide',
            outcome: 'failure',
            reason: redactSecrets(error instanceof Error ? error.message : String(error)),
            target,
          });
          throw error;
        }
        // The Task can change between the read above and the claim: another caller may have
        // claimed or decided it, or it may have left review. The outcome is the authority.
        if (outcome._tag === 'AlreadyDecided') return refuse('CONFLICT', APPROVAL_FINAL_MESSAGE);
        if (outcome._tag === 'NotAwaitingReview')
          return refuse('PRECONDITION_FAILED', DECISION_REFUSAL_MESSAGES['not-awaiting-review']);
        if (outcome._tag === 'UnknownTask') return refuse('NOT_FOUND', TASK_NOT_FOUND);
        if (outcome._tag === 'Contended') return refuse('CONFLICT', DECISION_IN_PROGRESS);
        if (outcome._tag === 'ClaimUnavailable')
          return refuse('NOT_IMPLEMENTED', NO_APPROVAL_CLAIMS);
        useLogger().audit({
          actor,
          action: 'approval.decided',
          outcome: 'success',
          target: { ...target, repository: outcome.task.repository },
        });
        return toDashboardTask(outcome.task);
      }),
  },
};

export type RpcRouter = typeof rpcRouter;
