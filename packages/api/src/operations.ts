import { createHash } from 'node:crypto';

import { CodeZero } from '@code-zero/agent';
import {
  applyDeploymentSettings,
  defaultDeploymentSettings,
  isModeAllowed,
  loadConfig,
  mayModifyRepository,
  narrowerMode,
  type Edition,
} from '@code-zero/config';
import { isSubscriptionProviderEnabled, modelFromEnvironment } from '@code-zero/models';
import {
  createRunner,
  LocalRunner,
  runnerOptionsFromPolicy,
  type RunnerPool,
} from '@code-zero/runner';
import {
  evidenceFromResult,
  now,
  redactSecrets,
  secretValuesFromEnvironment,
  taskId,
  type IssueRef,
  type NetworkPolicy,
  type ReviewInput,
  type RunnerDescription,
  type TaskResult,
} from '@code-zero/shared';
import {
  createProvider,
  GitHubIssueComments,
  GitHubPullRequests,
  issueBranchName,
  issueInputFromTask,
  parseIssueTask,
  prepareIssuePullRequest,
  prepareIssueValidationComment,
  providerForDelivery,
  readHeader,
  reviewInputFromEvent,
  type BranchFile,
  type ChangeRequestRef,
  type DeliveryScope,
  type IssueTask,
  type ProviderKind,
  type ReviewEvent,
  type WebhookHeaders,
} from '@code-zero/source-control';
import { z } from 'zod';

import {
  MemoryTaskStore,
  TaskScheduler,
  type ApprovalDecision,
  type TaskApproval,
  type ChangedFileSnapshot,
  type DeliveryClaimStore,
  type StoredTask,
  type TaskStore,
} from './control-plane.js';
import { runExecution, scheduleLimits, type RunPolicy } from './settings.js';
import { snapshotChangedFiles } from './snapshot.js';
import { claudeCodeProcessSpawner, claudeCodeRefusalReason } from './subscription-isolation.js';
import type { TaskSubject } from './types.js';
import { webhookOwner, type DeliveryLookup, type WebhookOwner } from './webhook-owner.js';

const TRAILING_SLASH = /\/$/u;

const defaultStore = new MemoryTaskStore();
const defaultScheduler = new TaskScheduler({
  maxConcurrent: 4,
  maxQueued: 100,
  maxConcurrentPerRepository: 1,
});

/** Backwards-compatible inspection hook for embedded callers and tests. */
export const tasks = defaultStore.records;

export const taskInput = z
  .object({
    repository: z.string().min(1),
    feedback: z.string().min(1).optional(),
    trigger: z.enum(['feedback', 'proactive']).default('feedback'),
    mode: z.enum(['observe', 'suggest', 'fix', 'autonomous']),
    source: z.string().optional(),
    files: z.array(z.string()).optional(),
  })
  .superRefine((input, context) => {
    if (input.trigger !== 'proactive' && input.feedback === undefined)
      context.addIssue({ code: 'custom', path: ['feedback'], message: 'Feedback is required' });
  });

/**
 * A Task id from the wire. Generated ids are `cz_` plus a UUID (39 characters); the bound keeps an
 * arbitrary string out of the audit trail, which records the id of every refused or unknown Task.
 */
export const taskIdInput = z.string().min(1).max(128);

/** The actor is never accepted from the wire; the transport derives it from the authenticated principal. */
export const approvalInput = z.object({
  taskId: taskIdInput,
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().max(2_000).optional(),
});

export function health() {
  return { status: 'ok' as const, service: 'code-zero', version: '0.4.0' };
}

export async function createTask(
  input: z.infer<typeof taskInput>,
  store: TaskStore = defaultStore,
  scheduler: TaskScheduler = defaultScheduler,
  policy?: RunPolicy,
): Promise<TaskResult> {
  return runTask(
    {
      repository: input.repository,
      mode: input.mode,
      trigger: input.trigger,
      ...(input.feedback ? { feedback: input.feedback } : {}),
      ...(input.source ? { source: input.source } : {}),
      ...(input.files ? { files: input.files } : {}),
    },
    { store, scheduler, ...(policy ? { policy } : {}) },
  );
}

export interface RunTaskOptions {
  store?: TaskStore;
  scheduler?: TaskScheduler;
  /** Optional hosted execution pool; its leases still expose only the Runner boundary. */
  runnerPool?: RunnerPool;
  /**
   * The deployment's settings this run is held to. Without one the repository's own policy
   * applies alone, which is how an embedded caller with no settings has always run.
   */
  policy?: RunPolicy;
  /** What the Task works on, recorded with it from the first write. A CLI Task has none. */
  subject?: TaskSubject;
}

/** Why a run never started: its mode is one the deployment's settings do not allow. */
function modeRefusal(mode: ReviewInput['mode']): string {
  return `Execution mode '${mode}' is not allowed by the deployment settings`;
}

/** Why a run on the managed cloud never started, or stopped before executing anything. */
const ISOLATION_UNAVAILABLE =
  'This deployment runs repository work only inside an isolated sandbox, and none is configured for this run';

/** Why a run stopped before executing anything: the runner built for it cannot enforce the deployment network policy. */
const NETWORK_CEILING_UNENFORCEABLE =
  'This deployment caps the network a run may reach, and the selected runner cannot enforce the deployment network policy; only a container sandbox or a hosted sandbox can hold a run to it';

/** Network policies ordered from the narrowest to the widest. */
const NETWORK_WIDTH: Readonly<Record<NetworkPolicy, number>> = { none: 0, restricted: 1, full: 2 };

/**
 * Whether the runner actually built can hold the run to the network it was given.
 *
 * A ceiling below `full` is an enforcement requirement, not a label. `LocalRunner` carries the
 * policy without enforcing it and says so (`isolated: false`), and a hosted provider may hand
 * back a runner with wider access than the lease asked for. `network` is the run's effective
 * policy — the repository's own, narrowed to the deployment's ceiling — so a runner whose access
 * is wider than that, and in particular anything but `none` when the run must have none, is
 * refused before the agent starts.
 */
function holdsNetworkPolicy(description: RunnerDescription, network: NetworkPolicy): boolean {
  return description.isolated && NETWORK_WIDTH[description.network] <= NETWORK_WIDTH[network];
}

/**
 * Whether a run that must be isolated has any sandbox to reach: the deployment's container sandbox,
 * or a hosted sandbox provider's pool. Decided before anything is recorded, because without either
 * the run could only execute on the service's own host.
 */
function lacksRequiredSandbox(policy: RunPolicy | undefined, runnerPool: RunnerPool | undefined) {
  return policy?.isolationRequired === true && policy.settings.runner === null && !runnerPool;
}

/**
 * Queue and run one unit of work, persisting its structured lifecycle and evidence.
 *
 * This composition root resolves policy and constructs the only execution boundary. Neither the
 * transport, persistence adapter, scheduler, nor dashboard can execute repository commands.
 */
export async function runTask(
  input: ReviewInput,
  options: RunTaskOptions = {},
): Promise<TaskResult> {
  const store = options.store ?? defaultStore;
  const scheduler = options.scheduler ?? defaultScheduler;
  const { policy } = options;
  const execution = policy ? runExecution(policy) : undefined;
  // Refused before anything is recorded: a run the settings never allowed did not happen, so it
  // leaves no task behind for the board to show as failed.
  if (execution && !isModeAllowed(execution, input.mode)) throw new Error(modeRefusal(input.mode));
  if (lacksRequiredSandbox(policy, options.runnerPool)) throw new Error(ISOLATION_UNAVAILABLE);
  const identifier = taskId();
  const timestamp = now();
  const record: StoredTask = {
    id: identifier,
    repository: repositoryLabel(input),
    status: 'queued',
    createdAt: timestamp,
    updatedAt: timestamp,
    events: [],
    ...(policy?.organization ? { organizationId: policy.organization.id } : {}),
    mode: input.mode,
    ...(options.subject ? { subject: options.subject } : {}),
  };
  await store.save(record);

  try {
    return await scheduler.schedule(
      input.repository,
      async () => {
        record.status = 'running';
        record.updatedAt = now();
        await store.save(record);

        // The repository's `.code-zero.yml` is untrusted input from the checkout; the deployment's
        // settings are applied over it, stricter winning, before anything reads the result.
        const repositoryConfig = await loadConfig(input.repository);
        const config = policy
          ? applyDeploymentSettings(repositoryConfig, policy.settings, execution)
          : repositoryConfig;
        let eventWrites = Promise.resolve();
        const writable = mayModifyRepository(config, input.mode);
        const lease = options.runnerPool
          ? await options.runnerPool.acquire({
              taskId: identifier,
              repository: input.repository,
              mode: input.mode,
              writable,
              network: config.permissions.network,
              leaseMs: config.agent.timeoutMs,
            })
          : undefined;
        const runner =
          lease?.runner ??
          createRunner(input.repository, runnerOptionsFromPolicy(config, writable));
        // A provider can hand back a runner that is not isolated; checked on what was actually built,
        // and before the agent starts, so nothing executes outside the sandbox the policy requires.
        if (policy?.isolationRequired && !runner.describe().isolated) {
          if (lease) await options.runnerPool?.release(lease.id);
          throw new Error(ISOLATION_UNAVAILABLE);
        }
        // Under a ceiling below `full` the run's network is a deployment policy, and a runner that
        // cannot enforce it — the host's, or a hosted one wider than the lease — is refused on the
        // same terms as a missing sandbox. Without a ceiling the repository's own choice stands.
        if (
          execution &&
          execution.maxNetwork !== 'full' &&
          !holdsNetworkPolicy(runner.describe(), config.permissions.network)
        ) {
          if (lease) await options.runnerPool?.release(lease.id);
          throw new Error(NETWORK_CEILING_UNENFORCEABLE);
        }
        // Refuses claude-code under container isolation when no CLI container image is configured,
        // and outright under a RunnerPool lease regardless of runner.isolation: SandboxProvider
        // (vitehub/cloudflare/vercel/custom) returns only a bounded-command Runner, never a live
        // process handle, so there is no way to route the CLI's duplex spawn through the same hosted
        // boundary the lease already gives repository commands — spawning it on the control-plane
        // host instead would bypass exactly the isolation, lifecycle, quota, and audit controls an
        // operator configured RunnerPool for. Reported to modelFromEnvironment as a refusal reason,
        // not by disabling the enable flag: the flag would also skip fallback selection, turning a
        // configured CODE_ZERO_MODEL_FALLBACK_PROVIDER into a run that fails outright instead of
        // degrading to it.
        const refusalReason =
          config.model.provider !== 'claude-code'
            ? undefined
            : lease
              ? 'A RunnerPool lease is active for this task; the claude-code CLI process cannot be ' +
                "routed through an arbitrary SandboxProvider's boundary, so it cannot honor the " +
                'isolation the lease provides for repository commands.'
              : claudeCodeRefusalReason(config, process.env);
        const spawnClaudeCodeProcess =
          config.model.provider === 'claude-code' &&
          refusalReason === undefined &&
          isSubscriptionProviderEnabled('claude-code', process.env)
            ? claudeCodeProcessSpawner(config, process.env)
            : undefined;
        const agent = new CodeZero({
          model: modelFromEnvironment(
            config.model,
            process.env,
            spawnClaudeCodeProcess,
            refusalReason,
          ),
          runner,
          config,
          taskIdentifier: identifier,
          onEvent: (event) => {
            record.events.push(event);
            record.updatedAt = event.timestamp;
            eventWrites = eventWrites.then(() => store.save(record));
          },
        });
        let result: TaskResult;
        let snapshot: ChangedFileSnapshot[] | undefined;
        try {
          // Resolved before the agent runs: a Check that commits would move HEAD under the diff.
          const base = await runner.resolveBase();
          result = await agent.run(input);
          // Captured through the run's own boundary before the lease is released, so publication
          // later reads exactly what the run verified, never whatever the checkout holds by then.
          if (result.changedFiles.length > 0)
            snapshot = await snapshotChangedFiles(runner, result.changedFiles, base);
        } finally {
          if (lease) await options.runnerPool?.release(lease.id);
        }
        await eventWrites;
        record.status = result.state;
        record.updatedAt = now();
        record.result = result;
        record.evidence = evidenceFromResult(result, input);
        if (snapshot) record.changedFileSnapshot = snapshot;
        await store.save(record);
        return result;
      },
      policy ? scheduleLimits(policy) : {},
    );
  } catch (error) {
    record.status = 'failed';
    record.updatedAt = now();
    record.events.push({
      state: 'failed',
      message: redactSecrets(error instanceof Error ? error.message : String(error)),
      timestamp: record.updatedAt,
    });
    await store.save(record);
    throw error;
  }
}

/** What became of one Approval decision. Each refusal is expected, so it is a value. */
export type ApprovalOutcome =
  | { readonly _tag: 'Recorded'; readonly task: StoredTask }
  /** An Approval is final: the Task has one, or one is recorded with its claim. */
  | { readonly _tag: 'AlreadyDecided' }
  /** Another caller holds a claim that records no decision yet. Retryable. */
  | { readonly _tag: 'Contended' }
  /** The store cannot claim an Approval atomically, so it decides nothing rather than race. */
  | { readonly _tag: 'ClaimUnavailable' }
  | { readonly _tag: 'NotAwaitingReview' }
  | { readonly _tag: 'UnknownTask' };

/**
 * Record the one Approval a Task may have.
 *
 * The claim records the decision in the same atomic step, before the Task record is written, so
 * of two callers deciding at once exactly one is recorded, and a recorded decision is final. The
 * other caller is answered `AlreadyDecided`. If the record write or the settle fails, the error
 * propagates and the claim stays unsettled. After the claim timeout the next caller takes the claim
 * over and writes the recorded decision, never its own: the Task KV is eventually consistent, so
 * that caller may still read the Task as undecided, and only the claim knows the first decision.
 */
export async function decideApproval(
  taskIdentifier: string,
  decision: ApprovalDecision,
  actor: string,
  comment: string | undefined,
  store: TaskStore = defaultStore,
): Promise<ApprovalOutcome> {
  const record = await store.get(taskIdentifier);
  if (!record) return { _tag: 'UnknownTask' };
  if (record.approval !== undefined) return { _tag: 'AlreadyDecided' };
  if (record.status !== 'needs-human') return { _tag: 'NotAwaitingReview' };
  const timestamp = now();
  const approval: TaskApproval = {
    decision,
    actor: redactSecrets(actor, secretValuesFromEnvironment()),
    comment: comment ? redactSecrets(comment, secretValuesFromEnvironment()) : null,
    decidedAt: timestamp,
  };
  const claim = await store.claimApproval(record.id, approval, new Date(timestamp));
  if (claim._tag === 'Unavailable') return { _tag: 'ClaimUnavailable' };
  if (claim._tag === 'Decided') return { _tag: 'AlreadyDecided' };
  if (claim._tag === 'Held') {
    const current = await store.get(record.id);
    return current?.approval === undefined ? { _tag: 'Contended' } : { _tag: 'AlreadyDecided' };
  }
  if (claim._tag === 'Abandoned') {
    // Another caller's decision is final. Finish writing it, and refuse this one.
    await writeApproval(store, record, claim.approval, claim.token);
    return { _tag: 'AlreadyDecided' };
  }
  await writeApproval(store, record, approval, claim.token);
  return { _tag: 'Recorded', task: record };
}

/** Write a recorded decision to the Task, then settle its claim so it never expires. */
async function writeApproval(
  store: TaskStore,
  record: StoredTask,
  approval: TaskApproval,
  token: string,
): Promise<void> {
  record.approval = approval;
  record.updatedAt = now();
  await store.save(record);
  await store.settleApproval(record.id, token, new Date(now())).catch((error: unknown) => {
    throw new Error('The Approval was written, but its claim could not be settled', {
      cause: error,
    });
  });
}

export interface WebhookRequest {
  /** The raw request body, exactly as received; signatures verify these bytes. */
  body: string;
  headers: WebhookHeaders;
}

/** One source-control provider a deployment accepts webhooks from, with its own secret. */
export interface ProviderWebhookConfig {
  kind: ProviderKind;
  secret: string;
}

export interface WebhookOptions {
  /** Providers this deployment listens to. One deployment may connect several. */
  providers: readonly ProviderWebhookConfig[];
  checkoutPath: string;
  ignoreAuthors?: readonly string[];
  store?: TaskStore;
  scheduler?: TaskScheduler;
  /** Credentials for publishing a GitHub issue run's verified changes as a pull request. */
  github?: { token: string | undefined; fetch?: typeof globalThis.fetch };
  /** In-flight delivery-key claims for issue events; defaults to a process-wide registry. */
  deliveries?: Map<string, Promise<WebhookOutcome>>;
  /**
   * Durable delivery claims shared across restarts and instances. Without one, redelivery
   * deduplication only spans this process's lifetime and its bounded in-memory registry.
   */
  deliveryClaims?: DeliveryClaimStore;
  /** The deployment's settings every run this delivery starts is held to. */
  policy?: RunPolicy;
  /**
   * Who owns each delivery. Without it every delivery is the deployment's own work, as a
   * self-hosted install with a single checkout has always run.
   */
  owners?: {
    readonly edition: Edition;
    /** What the store knows about the Installation and repository a delivery names. */
    readonly lookup: (scope: DeliveryScope) => Promise<DeliveryLookup>;
    /** The Installation and repository the verified payload names, or null when it names none. */
    readonly scope: (payload: unknown) => DeliveryScope | null;
  };
}

export type WebhookOutcome =
  | { status: 'rejected'; reason: string }
  | { status: 'ignored'; reason: string }
  /** No Organization may own this delivery, so it created no Task. The caller audits it. */
  | {
      status: 'refused';
      reason: string;
      repository: string;
      /** The Installation the delivery names, or null when it names none. */
      installationId: string | null;
    }
  | {
      status: 'accepted';
      result: TaskResult;
      provider: ProviderKind;
      changeRequest: ChangeRequestRef;
    }
  | {
      status: 'accepted';
      result: TaskResult;
      issue: IssueRef;
      /** The pull request the verified changes were published as, when one was earned. */
      openedPullRequest: { number: number; url: string } | null;
      /** Why no pull request was opened. Null when one was. */
      pullRequestReason: string | null;
      /** Whether the validation verdict was reported back on the issue, and why not otherwise. */
      validationComment: { posted: boolean; reason: string | null };
    };

/**
 * The GitHub issue-to-PR workflow currently only exists on the GitHub adapter: it depends on the
 * Git data API for branch and pull-request creation and has no equivalent implemented for the
 * other providers yet. It is dispatched here, ahead of the provider-neutral review-event path,
 * because it is not part of the shared `SourceControlProvider` review-event contract.
 */
export async function ingestWebhook(
  request: WebhookRequest,
  options: WebhookOptions,
): Promise<WebhookOutcome> {
  const kinds = options.providers.map((provider) => provider.kind);
  const provider = providerForDelivery(request.headers, kinds);
  if (!provider)
    return { status: 'rejected', reason: 'No configured provider recognizes this delivery' };
  const secret = options.providers.find((entry) => entry.kind === provider.kind)?.secret ?? '';

  if (!provider.verifyWebhook({ body: request.body, headers: request.headers }, secret))
    return { status: 'rejected', reason: 'Invalid webhook signature' };

  const eventName = provider.eventName(request.headers);
  if (eventName === undefined) return { status: 'ignored', reason: 'The delivery names no event' };

  let payload: unknown;
  try {
    payload = JSON.parse(request.body);
  } catch {
    return { status: 'rejected', reason: 'Webhook body is not valid JSON' };
  }

  if (provider.kind === 'github' && eventName === 'issues')
    return ingestIssueEvent(request, eventName, payload, options);

  const event = provider.parseReviewEvent(
    eventName,
    payload,
    options.ignoreAuthors ? { ignoreAuthors: options.ignoreAuthors } : {},
  );
  if (!event) return { status: 'ignored', reason: 'No actionable review feedback in this event' };

  // Repository policy first, as on the issue path: a pull request nobody asked to have reviewed
  // is ignored before any owner is looked up, so it leaves no refusal in the audit trail.
  let requested: ReviewInput['mode'] = 'observe';
  if (event.trigger === 'proactive') {
    const config = await loadConfig(options.checkoutPath);
    if (!config.proactive.enabled)
      return { status: 'ignored', reason: 'Proactive review is disabled by repository policy' };
    requested = config.mode;
  }

  // The owner is known before any claim, so a refused delivery leaves nothing standing.
  const { owner, installationId } = await deliveryOwner(payload, options);
  const delivered = { ...event.changeRequest, installationId };
  if (owner._tag === 'Refused') return refusedDelivery(owner.reason, delivered);
  const mismatch = await organizationCheckoutMismatch(
    owner,
    options.checkoutPath,
    event.changeRequest,
  );
  if (mismatch) return refusedDelivery(mismatch, delivered);
  const { mode, options: owned } = ownedRun(owner, requested, options);
  const refusal = settingsRefusal(owned, mode);
  if (refusal) return refusal;

  // A proactive trigger is unrequested work started on the delivery's own say-so — the same
  // description that fits a poller's pass over the same commit. Both claim this key before
  // running, so whichever channel reaches a commit first is the one that reviews it and the
  // other observes its recorded outcome instead of starting a second run. A `feedback` trigger is
  // a person asking for this review right now, which only a webhook delivers, so it runs directly.
  if (event.trigger === 'proactive' && options.deliveryClaims) {
    const key = reviewDeliveryKey(event.changeRequest);
    const claim = await options.deliveryClaims.claim(key);
    if (!claim.claimed) {
      if (isRecordedWebhookOutcome(claim.outcome)) return claim.outcome;
      return {
        status: 'ignored',
        reason: 'This commit is already claimed by an in-flight review',
      };
    }
    try {
      const outcome = await runReviewEvent(event, mode, owned);
      // Best effort: a lost outcome write must not fail the finished run, and the standing claim
      // marker still stops a duplicate; the redelivery is then declined instead of replayed.
      await options.deliveryClaims.complete(key, outcome).catch(() => undefined);
      return outcome;
    } catch (error) {
      // A transport-level failure recorded no outcome worth replaying; let a redelivery, or the
      // next poll pass, retry this commit.
      await options.deliveryClaims.release(key).catch(() => undefined);
      throw error;
    }
  }

  return runReviewEvent(event, mode, owned);
}

/**
 * Who owns a delivery that parsed into actionable work.
 *
 * A self-hosted delivery is the deployment's own work, so the store is never asked about it.
 */
async function deliveryOwner(
  payload: unknown,
  options: WebhookOptions,
): Promise<{ owner: WebhookOwner; installationId: string | null }> {
  const { owners } = options;
  if (!owners) return { owner: { _tag: 'Deployment' }, installationId: null };
  const scope = owners.edition === 'cloud' ? owners.scope(payload) : null;
  const lookup = scope ? await owners.lookup(scope) : null;
  return {
    owner: webhookOwner(owners.edition, scope, lookup),
    installationId: scope?.installationId ?? null,
  };
}

/**
 * The Mode and options a delivery runs under once an owner accepted it.
 *
 * An Organization's run takes the narrower of the requested Mode and the repository's, and is held
 * to the Organization's limits. Without deployment settings it starts from the defaults, which
 * are today's behaviour.
 */
function ownedRun(
  owner: Exclude<WebhookOwner, { _tag: 'Refused' }>,
  requested: ReviewInput['mode'],
  options: WebhookOptions,
): { mode: ReviewInput['mode']; options: WebhookOptions } {
  if (owner._tag === 'Deployment') return { mode: requested, options };
  return {
    mode: narrowerMode(requested, owner.mode),
    options: {
      ...options,
      policy: {
        ...(options.policy ?? { settings: defaultDeploymentSettings }),
        organization: { id: owner.organizationId, limits: owner.limits },
      },
    },
  };
}

/**
 * Why an Organization's delivery cannot run against the deployment's checkout, or null.
 *
 * The deployment has one configured checkout, and the delivery names the repository it is for. An
 * Organization owns the Task the delivery creates, so a checkout of another repository would put
 * that repository's review where the Organization can read it. The checkout's git identity is the
 * trusted side, as on the issue path. The deployment's own work is not held to it.
 */
async function organizationCheckoutMismatch(
  owner: Exclude<WebhookOwner, { _tag: 'Refused' }>,
  checkoutPath: string,
  repository: { readonly owner: string; readonly repo: string },
): Promise<string | null> {
  if (owner._tag !== 'Organization') return null;
  const identity = await new LocalRunner(checkoutPath).originRepository();
  return checkoutRepositoryMismatch(identity, repository);
}

function refusedDelivery(
  reason: string,
  target: { owner: string; repo: string; installationId: string | null },
): WebhookOutcome {
  return {
    status: 'refused',
    reason,
    repository: `${target.owner}/${target.repo}`,
    installationId: target.installationId,
  };
}

/**
 * An outcome for a delivery whose run the deployment's settings would refuse, or null.
 *
 * Answered before any claim is taken, so a refused delivery leaves nothing standing for a later
 * redelivery, after the settings change, to trip over.
 */
function settingsRefusal(
  options: WebhookOptions,
  mode: ReviewInput['mode'],
): WebhookOutcome | null {
  if (!options.policy) return null;
  if (!isModeAllowed(runExecution(options.policy), mode))
    return { status: 'ignored', reason: `The deployment settings do not allow ${mode} runs` };
  if (lacksRequiredSandbox(options.policy, undefined))
    return { status: 'ignored', reason: ISOLATION_UNAVAILABLE };
  return null;
}

/**
 * The idempotency key for one proactive review of one change-request commit.
 *
 * Shared with `apps/web`'s poller, which claims the identical key for the identical reason:
 * a webhook delivery and a polling pass are two channels that can each notice the same commit
 * needs review, and only one of them should act on it. Provider, owner, repository, change-request
 * number, and head commit are exactly what distinguishes one reviewable commit from every other —
 * the same tuple {@link ChangeRequestRef} already carries.
 */
export function reviewDeliveryKey(ref: ChangeRequestRef): string {
  return `review:${ref.provider}:${ref.owner}/${ref.repo}#${String(ref.number)}@${ref.headSha}`;
}

async function runReviewEvent(
  event: ReviewEvent,
  mode: ReviewInput['mode'],
  options: WebhookOptions,
): Promise<WebhookOutcome> {
  const runOptions: RunTaskOptions = {
    ...(options.store ? { store: options.store } : {}),
    ...(options.scheduler ? { scheduler: options.scheduler } : {}),
    ...(options.policy ? { policy: options.policy } : {}),
    subject: pullRequestSubject(event.changeRequest),
  };
  const result = await runTask(
    reviewInputFromEvent(event, { checkoutPath: options.checkoutPath, mode }),
    runOptions,
  );
  return {
    status: 'accepted',
    result,
    provider: event.changeRequest.provider,
    changeRequest: event.changeRequest,
  };
}

/** Process-wide issue delivery claims, bounded so redelivery tracking cannot grow without limit. */
const defaultDeliveries = new Map<string, Promise<WebhookOutcome>>();
const MAX_DELIVERY_CLAIMS = 10_000;

/**
 * Run one scoped GitHub issue task and, when the run earns it, publish the result as a pull
 * request.
 *
 * The issue text is untrusted input: it becomes feedback for the runtime to validate, the run mode
 * comes only from repository policy, and policy must opt in (`issues.enabled` plus the required
 * label) before any model call happens. Before any work starts, the issue's claimed repository is
 * bound to the checkout's own git identity, and the delivery is claimed atomically so a GitHub
 * redelivery observes the recorded outcome instead of starting a second run. A failed publication
 * never fails the run — the evidence is already persisted — it is reported as the reason no pull
 * request exists.
 */
async function ingestIssueEvent(
  request: WebhookRequest,
  eventName: string,
  payload: unknown,
  options: WebhookOptions,
): Promise<WebhookOutcome> {
  const config = await loadConfig(options.checkoutPath);
  if (!config.issues.enabled)
    return { status: 'ignored', reason: 'Issue tasks are disabled by repository policy' };

  const task = parseIssueTask(eventName, payload, {
    requireLabel: config.issues.requireLabel,
    ...(options.ignoreAuthors ? { ignoreAuthors: options.ignoreAuthors } : {}),
  });
  if (!task) return { status: 'ignored', reason: 'No actionable issue task in this event' };
  // The owner is known before any claim, so a refused delivery leaves nothing standing.
  const { owner, installationId } = await deliveryOwner(payload, options);
  if (owner._tag === 'Refused')
    return refusedDelivery(owner.reason, { ...task.issue, installationId });
  const { mode, options: owned } = ownedRun(owner, config.mode, options);
  const refusal = settingsRefusal(owned, mode);
  if (refusal) return refusal;

  const identity = await new LocalRunner(options.checkoutPath).originRepository();
  const mismatch = checkoutRepositoryMismatch(identity, task.issue);
  if (mismatch) return { status: 'rejected', reason: mismatch };

  // The claim is registered before the work starts, so a concurrent redelivery shares the
  // in-flight outcome rather than racing a second run past the check above.
  const deliveries = options.deliveries ?? defaultDeliveries;
  const key = issueDeliveryKey(request, eventName);
  const claimed = deliveries.get(key);
  if (claimed) return claimed;

  // The durable claim is also taken before the work starts, so a redelivery after a process
  // restart, on another instance, or after the in-memory claim above was evicted observes the
  // recorded outcome instead of starting a duplicate run.
  if (options.deliveryClaims) {
    const claim = await options.deliveryClaims.claim(key);
    if (!claim.claimed) {
      if (isRecordedWebhookOutcome(claim.outcome)) return claim.outcome;
      return {
        status: 'ignored',
        reason: 'This delivery is already claimed by an in-flight run',
      };
    }
  }

  if (deliveries.size >= MAX_DELIVERY_CLAIMS) {
    const oldest = deliveries.keys().next().value;
    if (oldest !== undefined) deliveries.delete(oldest);
  }
  const outcome = runIssueTask(
    task,
    { mode, validationComment: config.issues.validationComment },
    owned,
  );
  deliveries.set(key, outcome);
  try {
    const settled = await outcome;
    // Best effort: a lost outcome write must not fail the finished run, and the standing claim
    // marker still stops a duplicate; the redelivery is then declined instead of replayed.
    await options.deliveryClaims?.complete(key, settled).catch(() => undefined);
    return settled;
  } catch (error) {
    // A transport-level failure recorded no outcome worth replaying; let a redelivery retry.
    deliveries.delete(key);
    await options.deliveryClaims?.release(key).catch(() => undefined);
    throw error;
  }
}

/**
 * Narrow a durably recorded delivery outcome back to the webhook contract. Anything else in the
 * record (an in-flight marker's null, or a corrupted value) replays nothing.
 */
function isRecordedWebhookOutcome(value: unknown): value is WebhookOutcome {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    (value.status === 'rejected' || value.status === 'ignored' || value.status === 'accepted')
  );
}

/** The pull request a review Task works on, as its delivery named it. */
function pullRequestSubject(ref: ChangeRequestRef): TaskSubject {
  return {
    _tag: 'PullRequest',
    provider: ref.provider,
    owner: ref.owner,
    repo: ref.repo,
    number: ref.number,
    details: ref.details ?? null,
  };
}

/** The GitHub issue an issue Task works on, with the link built from its own coordinates. */
function issueSubject(task: IssueTask): TaskSubject {
  const { owner, repo, number } = task.issue;
  return {
    _tag: 'Issue',
    owner,
    repo,
    number,
    title: task.title,
    url: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${String(number)}`,
  };
}

async function runIssueTask(
  task: IssueTask,
  policy: { mode: ReviewInput['mode']; validationComment: boolean },
  options: WebhookOptions,
): Promise<WebhookOutcome> {
  const runOptions: RunTaskOptions = {
    ...(options.store ? { store: options.store } : {}),
    ...(options.scheduler ? { scheduler: options.scheduler } : {}),
    ...(options.policy ? { policy: options.policy } : {}),
    subject: issueSubject(task),
  };
  const result = await runTask(
    issueInputFromTask(task, { checkoutPath: options.checkoutPath, mode: policy.mode }),
    runOptions,
  );

  let validationComment: { posted: boolean; reason: string | null } = {
    posted: false,
    reason: 'Validation comments are disabled by repository policy',
  };
  if (policy.validationComment) {
    try {
      const report = await publishIssueValidation(result.id, {
        token: options.github?.token,
        ...(options.github?.fetch ? { fetch: options.github.fetch } : {}),
        ...(options.store ? { store: options.store } : {}),
      });
      validationComment = report.posted
        ? { posted: true, reason: null }
        : { posted: false, reason: report.reason };
    } catch (error) {
      validationComment = {
        posted: false,
        reason: redactSecrets(error instanceof Error ? error.message : String(error)),
      };
    }
  }

  let openedPullRequest: { number: number; url: string } | null = null;
  let pullRequestReason: string | null = null;
  try {
    const publication = await openIssuePullRequest(result.id, {
      token: options.github?.token,
      checkoutPath: options.checkoutPath,
      ...(options.github?.fetch ? { fetch: options.github.fetch } : {}),
      ...(options.store ? { store: options.store } : {}),
    });
    if (publication.opened)
      openedPullRequest = { number: publication.number, url: publication.url };
    else pullRequestReason = publication.reason;
  } catch (error) {
    pullRequestReason = redactSecrets(error instanceof Error ? error.message : String(error));
  }
  return {
    status: 'accepted',
    result,
    issue: task.issue,
    openedPullRequest,
    pullRequestReason,
    validationComment,
  };
}

export interface PublishIssueValidationOptions {
  token: string | undefined;
  fetch?: typeof globalThis.fetch;
  store?: TaskStore;
}

export type IssueValidationOutcome =
  | { posted: true; commentId: number }
  | { posted: false; reason: string };

/**
 * Report a finished issue run's validation verdict back on its issue.
 *
 * Whether there is a verdict to report — and what it says — is decided by
 * `prepareIssueValidationComment` from the persisted evidence alone; this composition root only
 * supplies the stored bundle and posts the composed comment. Report-only: nothing here can label,
 * edit, close, or otherwise act on the issue.
 */
export async function publishIssueValidation(
  taskIdentifier: string,
  options: PublishIssueValidationOptions,
): Promise<IssueValidationOutcome> {
  const task = await (options.store ?? defaultStore).get(taskIdentifier);
  const evidence = task?.evidence;
  if (!evidence) return { posted: false, reason: `Unknown task: ${taskIdentifier}` };

  const comment = prepareIssueValidationComment(evidence);
  if (!comment.ready) return { posted: false, reason: comment.reason };
  const issue = evidence.issue;
  if (!issue)
    return { posted: false, reason: 'The run does not reference the issue it worked on.' };
  if (!options.token) return { posted: false, reason: 'GITHUB_TOKEN is not configured' };

  const commentId = await new GitHubIssueComments({
    token: options.token,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  }).create(issue, comment.body);
  return { posted: true, commentId };
}

/**
 * The idempotency key for one issue delivery. GitHub's delivery identifier is preferred; without
 * one, a redelivered event still carries a byte-identical body, so its digest recognizes it.
 */
function issueDeliveryKey(request: WebhookRequest, eventName: string): string {
  const delivery = readHeader(request.headers, 'x-github-delivery');
  if (delivery !== undefined && delivery.length > 0) return `delivery:${delivery}`;
  return `payload:${createHash('sha256').update(`${eventName}\n${request.body}`).digest('hex')}`;
}

export interface OpenIssuePullRequestOptions {
  token: string | undefined;
  checkoutPath: string;
  fetch?: typeof globalThis.fetch;
  store?: TaskStore;
}

export type IssuePullRequestOutcome =
  | { opened: true; number: number; url: string }
  | { opened: false; reason: string };

/**
 * Publish a finished issue run as an isolated branch and review-ready pull request.
 *
 * Whether the run has earned a pull request is decided by `prepareIssuePullRequest` alone; this
 * composition root only supplies the stored evidence and the immutable snapshot captured when the
 * run finished, and hands both to the GitHub adapter. The live checkout is never re-read, so a
 * mutation after verification cannot be published under the run's evidence, and the target
 * repository must match the checkout's own git identity before anything is sent. The default
 * branch is never pushed to: changes land on a fresh `issues.branchPrefix` branch whose name
 * contains no issue text.
 */
export async function openIssuePullRequest(
  taskIdentifier: string,
  options: OpenIssuePullRequestOptions,
): Promise<IssuePullRequestOutcome> {
  const task = await (options.store ?? defaultStore).get(taskIdentifier);
  const evidence = task?.evidence;
  if (!evidence) return { opened: false, reason: `Unknown task: ${taskIdentifier}` };

  const readiness = prepareIssuePullRequest(evidence);
  if (!readiness.ready) return { opened: false, reason: readiness.reason };
  const issue = evidence.issue;
  if (!issue)
    return { opened: false, reason: 'The run does not reference the issue it worked on.' };
  if (!options.token) return { opened: false, reason: 'GITHUB_TOKEN is not configured' };

  const identity = await new LocalRunner(options.checkoutPath).originRepository();
  const mismatch = checkoutRepositoryMismatch(identity, issue);
  if (mismatch) return { opened: false, reason: mismatch };

  const snapshot = new Map(
    task.changedFileSnapshot?.map((file) => [file.path, file.contentBase64]),
  );
  const files: BranchFile[] = [];
  for (const path of evidence.changedFiles) {
    const contentBase64 = snapshot.get(path);
    if (contentBase64 === undefined)
      return {
        opened: false,
        reason: 'No immutable snapshot of the verified changes covers every changed file.',
      };
    files.push({ path, contentBase64 });
  }

  const config = await loadConfig(options.checkoutPath);

  const pulls = new GitHubPullRequests({
    token: options.token,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const target = { owner: issue.owner, repo: issue.repo };
  const base = await pulls.defaultBranch(target);
  const branch = issueBranchName(config.issues.branchPrefix, issue, taskIdentifier);
  await pulls.publishBranch(target, {
    branch,
    baseSha: base.sha,
    message: `${readiness.title}\n\nCloses #${String(issue.number)}.`,
    files,
  });
  const opened = await pulls.openPullRequest(target, {
    title: readiness.title,
    body: readiness.body,
    head: branch,
    base: base.name,
  });
  return { opened: true, ...opened };
}

export interface PublishOptions {
  token: string | undefined;
  /** API base URL, required for self-hosted providers. */
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  store?: TaskStore;
}

const statusTokenVariables: Record<ProviderKind, string> = {
  github: 'GITHUB_TOKEN',
  gitlab: 'GITLAB_TOKEN',
  'bitbucket-cloud': 'BITBUCKET_CLOUD_TOKEN',
  'bitbucket-data-center': 'BITBUCKET_DATA_CENTER_TOKEN',
  gitea: 'GITEA_TOKEN',
};

/** The status credential for one provider, from its fixed environment variable. */
export function statusTokenFromEnvironment(kind: ProviderKind): string | undefined {
  return process.env[statusTokenVariables[kind]];
}

export function githubTokenFromEnvironment(): string | undefined {
  return statusTokenFromEnvironment('github');
}

export async function publishEvidence(
  target: ChangeRequestRef,
  taskIdentifier: string,
  options: PublishOptions,
): Promise<{ published: boolean; reason?: string }> {
  if (!options.token)
    return {
      published: false,
      reason: `${statusTokenVariables[target.provider]} is not configured`,
    };
  const task = await (options.store ?? defaultStore).get(taskIdentifier);
  if (!task?.evidence) return { published: false, reason: `Unknown task: ${taskIdentifier}` };
  const publisher = createProvider(target.provider).statusPublisher({
    token: options.token,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const publication = await publisher.publish(target, task.evidence);
  return { published: true, ...(publication.degraded ? { reason: publication.degraded } : {}) };
}

/**
 * Why an issue's claimed repository cannot be served by this checkout, or null when it can.
 *
 * The webhook payload names its own owner and repository, so those fields alone must never select
 * a publication target: a token authorized for several repositories would happily write one
 * checkout's content into another. The checkout's git identity is the trusted side, and an absent
 * or ambiguous identity fails closed.
 */
function checkoutRepositoryMismatch(
  identity: { owner: string; repo: string } | null,
  issue: { readonly owner: string; readonly repo: string },
): string | null {
  if (!identity)
    return 'The checkout does not declare a single trusted origin repository, so the event cannot be bound to it.';
  if (
    identity.owner.toLowerCase() !== issue.owner.toLowerCase() ||
    identity.repo.toLowerCase() !== issue.repo.toLowerCase()
  )
    return `The event claims repository ${issue.owner}/${issue.repo}, but the checkout tracks ${identity.owner}/${identity.repo}.`;
  return null;
}

function repositoryLabel(input: ReviewInput): string {
  if (input.pullRequest) return `${input.pullRequest.owner}/${input.pullRequest.repo}`;
  const normalized = input.repository.replaceAll('\\', '/').replace(TRAILING_SLASH, '');
  return redactSecrets(normalized.split('/').at(-1) || 'repository');
}
