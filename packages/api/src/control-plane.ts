import { createHash, randomUUID } from 'node:crypto';

import {
  now,
  redactSecrets,
  secretValuesFromEnvironment,
  type BaseContent,
  type EvidenceBundle,
} from '@code-zero/shared';

import {
  describeProblems,
  parseStoredTask,
  reportOnce,
  warnStoredTask,
  type StoredTaskReporter,
} from './stored-task.js';
import type { DashboardTask, TaskApproval } from './types.js';

export type { ApprovalDecision, ControlPlaneTaskStatus, TaskApproval } from './types.js';

/**
 * One changed file's verified content, or null when the change deleted the file.
 *
 * The content is base64 of the file's exact bytes, not decoded text: a snapshot passes through
 * JSON persistence and back into Git blob creation, and a string decode would silently replace
 * invalid UTF-8 sequences, publishing different bytes than the run verified.
 */
export interface ChangedFileSnapshot {
  path: string;
  contentBase64: string | null;
  /**
   * What the file held at the commit `HEAD` named when the Task started, read through the same
   * boundary.
   * Absent on a snapshot stored before the base was recorded.
   */
  base?: BaseContent;
}

/** Durable, deliberately narrow task history. Review input and checkout paths are never stored. */
export interface StoredTask extends DashboardTask {
  evidence?: EvidenceBundle;
  /**
   * Immutable contents of the run's changed files, captured through the run's own boundary the
   * moment it finished. Publication reads from this snapshot, never from the live checkout, so a
   * mutation after verification cannot ride along under the run's evidence.
   */
  changedFileSnapshot?: ChangedFileSnapshot[];
}

export interface TaskStore {
  get(id: string): Promise<StoredTask | undefined>;
  list(): Promise<StoredTask[]>;
  save(task: StoredTask): Promise<void>;
  clear?(): Promise<void>;
  /**
   * Claims the one Approval a Task may have and records `approval` with the claim, before the Task
   * record is written. Exactly one caller holds the claim at a time, across instances, and the
   * first decision recorded is final.
   */
  claimApproval(taskId: string, approval: TaskApproval, at: Date): Promise<ApprovalClaim>;
  /** Marks a claim as written: its Approval is on the Task record, so the claim never expires. */
  settleApproval(taskId: string, token: string, at: Date): Promise<void>;
}

/** The answer to one claim on a Task's Approval. */
export type ApprovalClaim =
  /** This caller holds the claim, and it records this caller's decision. */
  | { readonly _tag: 'Claimed'; readonly token: string }
  /**
   * Another caller recorded `approval` and never settled it within the timeout. This caller now
   * holds the claim and must write `approval` to the Task, not its own decision.
   */
  | { readonly _tag: 'Abandoned'; readonly token: string; readonly approval: TaskApproval }
  /** Another caller recorded `approval`. It is final. */
  | { readonly _tag: 'Decided'; readonly approval: TaskApproval }
  /** Another caller holds a live claim that records no decision. */
  | { readonly _tag: 'Held' }
  /** This store cannot claim atomically, so it refuses rather than race. */
  | { readonly _tag: 'Unavailable' };

/**
 * Where each Task's one Approval is claimed. Every implementation is atomic.
 *
 * A claim records its decision in the same atomic step, and a recorded decision is final. A claim
 * that was never settled and is older than {@link APPROVAL_CLAIM_TIMEOUT_MS} is abandoned: its
 * holder died or failed after the claim. The next claim takes it over and must write the recorded
 * decision, so a Task never stays undecided and never takes a second decision. Only a claim that
 * records no decision, made before decisions were recorded with it, takes a new decision.
 */
export interface ApprovalClaims {
  claim(
    taskId: string,
    approval: TaskApproval,
    at: Date,
  ): Promise<Exclude<ApprovalClaim, { _tag: 'Unavailable' }>>;
  /** Only the holder named by `token` settles; a stale holder's call changes nothing. */
  settle(taskId: string, token: string, at: Date): Promise<void>;
}

/** How long an unsettled claim stands before the next caller may take it over. */
export const APPROVAL_CLAIM_TIMEOUT_MS = 60_000;

/** Minimal surface shared by Nitro storage, Redis/KV drivers, and deterministic test stores. */
export interface KeyValueStorage {
  getItem(key: string): Promise<unknown>;
  setItem(key: string, value: unknown): Promise<void>;
  getKeys(base?: string): Promise<string[]>;
  removeItem?(key: string): Promise<void>;
  /**
   * Write the record only when the key is absent, atomically when the driver can promise it.
   * Returns whether this caller created the record. Drivers without a conditional-write
   * primitive omit this method and callers fall back to a read-then-write claim.
   */
  setItemIfAbsent?(key: string, value: unknown): Promise<boolean>;
}

const TASK_PREFIX = 'tasks:';

/**
 * Persists redacted records through Nitro's provider-neutral storage layer.
 *
 * Approvals are claimed through `approvalClaims` when the composition root gives one, such as the
 * database. Without one, a storage with an atomic conditional create claims them itself. A storage
 * with neither, such as an eventually consistent KV, refuses every decision rather than race.
 */
export class PersistentTaskStore implements TaskStore {
  private readonly approvalClaims: ApprovalClaims | undefined;

  /**
   * @param report Hears of every stored record a read or a write could not take in full. Defaults
   *   to a warning on the server log, once per record and failure.
   */
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly secrets: readonly string[] = secretValuesFromEnvironment(),
    approvalClaims?: ApprovalClaims,
    private readonly report: StoredTaskReporter = reportOnce(warnStoredTask),
  ) {
    this.approvalClaims = approvalClaims ?? conditionalClaims(storage);
  }

  async get(id: string): Promise<StoredTask | undefined> {
    const key = `${TASK_PREFIX}${id}`;
    return readStoredTask(key, await this.storage.getItem(key), this.report);
  }

  async list(): Promise<StoredTask[]> {
    const keys = await this.storage.getKeys(TASK_PREFIX);
    const records = await Promise.all(
      keys.map(async (key) => readStoredTask(key, await this.storage.getItem(key), this.report)),
    );
    return records
      .filter((task) => task !== undefined)
      .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async save(task: StoredTask): Promise<void> {
    const key = `${TASK_PREFIX}${task.id}`;
    await this.storage.setItem(key, sanitizeTask(key, task, this.secrets, this.report));
  }

  async claimApproval(taskId: string, approval: TaskApproval, at: Date): Promise<ApprovalClaim> {
    return this.approvalClaims
      ? this.approvalClaims.claim(taskId, approval, at)
      : { _tag: 'Unavailable' };
  }

  async settleApproval(taskId: string, token: string, at: Date): Promise<void> {
    await this.approvalClaims?.settle(taskId, token, at);
  }
}

/** The storage's own Approval claims, when it can create a key atomically. */
function conditionalClaims(storage: KeyValueStorage): ApprovalClaims | undefined {
  return hasConditionalCreate(storage) ? keyValueApprovalClaims(storage) : undefined;
}

function hasConditionalCreate(storage: KeyValueStorage): storage is ConditionalStorage {
  return typeof storage.setItemIfAbsent === 'function';
}

const APPROVAL_PREFIX = 'approvals:';

interface ApprovalClaimMarker {
  token: string;
  claimedAt: string;
  /** Set once the Approval is written. A settled claim never expires. */
  settled: boolean;
  /** The decision this claim records. Absent only on a marker written before decisions were. */
  approval?: TaskApproval;
}

function isApprovalClaimMarker(value: unknown): value is ApprovalClaimMarker {
  return (
    isRecord(value) &&
    typeof value.token === 'string' &&
    typeof value.claimedAt === 'string' &&
    typeof value.settled === 'boolean' &&
    (value.approval === undefined || isTaskApproval(value.approval))
  );
}

function isTaskApproval(value: unknown): value is TaskApproval {
  return (
    isRecord(value) &&
    (value.decision === 'approved' || value.decision === 'rejected') &&
    typeof value.actor === 'string' &&
    (value.comment === null || typeof value.comment === 'string') &&
    typeof value.decidedAt === 'string'
  );
}

/** One generation of a Task's claim. A takeover opens the next generation; none is overwritten. */
function approvalClaimKey(taskId: string, generation: number): string {
  return `${APPROVAL_PREFIX}${taskId}:${String(generation)}`;
}

type ConditionalStorage = KeyValueStorage & Required<Pick<KeyValueStorage, 'setItemIfAbsent'>>;

/**
 * Approval claims on a storage driver with an atomic conditional create.
 *
 * Each generation of a Task's claim is one key, created at most once by `setItemIfAbsent`, so one
 * caller wins each generation, and the marker it creates records its decision. Only that holder
 * writes to it again, to settle it. When a generation is unsettled and older than the timeout, the
 * next claim moves to the next generation and races for that one, carrying the decision the
 * abandoned generation recorded. A token is `<generation>:<uuid>`, so a stale holder settles only
 * its own generation.
 */
function keyValueApprovalClaims(storage: ConditionalStorage): ApprovalClaims {
  async function ownMarker(taskId: string, token: string) {
    const generation = Number(token.slice(0, token.indexOf(':')));
    const key = approvalClaimKey(taskId, generation);
    const marker = await storage.getItem(key);
    return isApprovalClaimMarker(marker) && marker.token === token ? { key, marker } : null;
  }
  return {
    async claim(taskId, approval, at) {
      // The decision an abandoned generation recorded. The next generation records it again.
      let inherited: TaskApproval | undefined;
      for (let generation = 0; ; generation += 1) {
        const marker: ApprovalClaimMarker = {
          token: `${String(generation)}:${randomUUID()}`,
          claimedAt: at.toISOString(),
          settled: false,
          approval: inherited ?? approval,
        };
        const key = approvalClaimKey(taskId, generation);
        if (await storage.setItemIfAbsent(key, marker))
          return inherited
            ? { _tag: 'Abandoned', token: marker.token, approval: inherited }
            : { _tag: 'Claimed', token: marker.token };
        const standing = await storage.getItem(key);
        // A record this code did not write is never taken over: fail closed.
        if (!isApprovalClaimMarker(standing)) return { _tag: 'Held' };
        const abandoned =
          !standing.settled &&
          at.getTime() - Date.parse(standing.claimedAt) > APPROVAL_CLAIM_TIMEOUT_MS;
        if (!abandoned)
          return standing.approval
            ? { _tag: 'Decided', approval: standing.approval }
            : { _tag: 'Held' };
        inherited = standing.approval ?? inherited;
      }
    },
    async settle(taskId, token) {
      const own = await ownMarker(taskId, token);
      if (own) await storage.setItem(own.key, { ...own.marker, settled: true });
    },
  };
}

/** A storage that lives in this process, with the conditional create a single process can promise. */
function memoryStorage(): ConditionalStorage {
  const values = new Map<string, unknown>();
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => void values.set(key, structuredClone(value)),
    getKeys: async (base = '') => [...values.keys()].filter((key) => key.startsWith(base)),
    removeItem: async (key) => void values.delete(key),
    async setItemIfAbsent(key, value) {
      if (values.has(key)) return false;
      values.set(key, structuredClone(value));
      return true;
    },
  };
}

/** Approval claims held in this process: atomic for one process, and lost when it exits. */
export function memoryApprovalClaims(): ApprovalClaims {
  return keyValueApprovalClaims(memoryStorage());
}

/** The answer to one delivery-claim attempt: sole ownership, or what the earlier claim decided. */
export type DeliveryClaim =
  | { claimed: true }
  /** `outcome` is null while the earlier claim is still in flight or was lost mid-run. */
  | { claimed: false; outcome: unknown };

/**
 * Durable, atomically claimed webhook-delivery outcomes.
 *
 * A claim is taken before any work starts and survives process restarts, other instances, and
 * in-memory eviction, so a redelivered event observes the recorded outcome instead of starting
 * a duplicate run.
 */
export interface DeliveryClaimStore {
  /** Atomically claim a delivery key, or report the standing claim's recorded outcome. */
  claim(key: string): Promise<DeliveryClaim>;
  /** Record the delivery's final outcome under this caller's claim so redeliveries replay it. */
  complete(key: string, outcome: unknown): Promise<void>;
  /** Discard an unfinished claim so a redelivery may retry after a transport failure. */
  release(key: string): Promise<void>;
}

const DELIVERY_PREFIX = 'deliveries:';

interface DeliveryClaimRecord {
  claimedAt: string;
  outcome: unknown;
}

/**
 * Delivery claims persisted through the same provider-neutral storage layer as task records.
 *
 * The claim marker is written before the work it guards. Drivers that expose
 * {@link KeyValueStorage.setItemIfAbsent} make the claim an atomic conditional create across
 * instances. Drivers without one never get a bare write-then-read (which is last-writer-wins, so
 * a later writer would read back its own token and claim alongside the earlier winner): the claim
 * runs a splitter instead. Each contender first records itself in a contender register, then
 * treats an existing marker as a closed door, writes the marker, and owns the delivery only when
 * the register still holds its own token. Any interleaving that could have produced a second
 * owner is instead observed as a closed door or an overwritten register, so at most one contender
 * ever claims; under a pathological interleaving every contender may lose, which reports the
 * standing (unfinished) claim — the same safe refusal as a claim lost mid-run — rather than
 * starting duplicate work.
 */
export class PersistentDeliveryClaimStore implements DeliveryClaimStore {
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly secrets: readonly string[] = secretValuesFromEnvironment(),
  ) {}

  async claim(key: string): Promise<DeliveryClaim> {
    const storageKey = deliveryStorageKey(key);
    const marker: DeliveryClaimRecord = { claimedAt: now(), outcome: null };
    if (this.storage.setItemIfAbsent) {
      if (await this.storage.setItemIfAbsent(storageKey, marker)) return { claimed: true };
      return { claimed: false, outcome: await this.recordedOutcome(storageKey) };
    }
    // Splitter arbitration for drivers without a conditional create. Order is load-bearing:
    // register first, then check the door, then close it, then read the register back. A winner's
    // read-back proves no other contender registered after it; any such contender must have
    // registered before the winner closed the door and would therefore have lost the read-back
    // itself, or registered after and seen the door closed. Two contenders can never both win.
    const token = randomUUID();
    const contenderKey = contenderStorageKey(storageKey);
    await this.storage.setItem(contenderKey, token);
    const existing = await this.storage.getItem(storageKey);
    if (isDeliveryClaimRecord(existing)) return { claimed: false, outcome: existing.outcome };
    await this.storage.setItem(storageKey, marker);
    const lastContender = await this.storage.getItem(contenderKey);
    if (lastContender === token) return { claimed: true };
    return { claimed: false, outcome: await this.recordedOutcome(storageKey) };
  }

  async complete(key: string, outcome: unknown): Promise<void> {
    const record: DeliveryClaimRecord = {
      claimedAt: now(),
      outcome: redactDeep(outcome, this.secrets),
    };
    await this.storage.setItem(deliveryStorageKey(key), record);
  }

  async release(key: string): Promise<void> {
    const storageKey = deliveryStorageKey(key);
    // The contender register goes first so a retry never reads a stale token as its own loss.
    await this.storage.removeItem?.(contenderStorageKey(storageKey));
    await this.storage.removeItem?.(storageKey);
  }

  private async recordedOutcome(storageKey: string): Promise<unknown> {
    const record = await this.storage.getItem(storageKey);
    return isDeliveryClaimRecord(record) ? record.outcome : null;
  }
}

/** Delivery keys embed caller-supplied identifiers; hashing keeps every byte storage-safe. */
function deliveryStorageKey(key: string): string {
  return `${DELIVERY_PREFIX}${createHash('sha256').update(key).digest('hex')}`;
}

/** The splitter's contender register for one delivery; the hex digest cannot collide with it. */
function contenderStorageKey(storageKey: string): string {
  return `${storageKey}:contender`;
}

function isDeliveryClaimRecord(value: unknown): value is DeliveryClaimRecord {
  return isRecord(value) && typeof value.claimedAt === 'string' && 'outcome' in value;
}

/** In-memory adapter used by embedded callers and tests; production Nitro routes use storage. */
export class MemoryTaskStore implements TaskStore {
  readonly records = new Map<string, StoredTask>();

  /** @param report Hears of every record a read or a write could not take in full. */
  constructor(private readonly report: StoredTaskReporter = reportOnce(warnStoredTask)) {}

  async get(id: string): Promise<StoredTask | undefined> {
    const record = this.records.get(id);
    return record === undefined
      ? undefined
      : readStoredTask(id, structuredClone(record), this.report);
  }

  async list(): Promise<StoredTask[]> {
    return Array.from(this.records, ([id, task]) =>
      readStoredTask(id, structuredClone(task), this.report),
    )
      .filter((task) => task !== undefined)
      .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async save(task: StoredTask): Promise<void> {
    this.records.set(
      task.id,
      sanitizeTask(task.id, task, secretValuesFromEnvironment(), this.report),
    );
  }

  private approvalClaims = memoryApprovalClaims();

  claimApproval(taskId: string, approval: TaskApproval, at: Date): Promise<ApprovalClaim> {
    return this.approvalClaims.claim(taskId, approval, at);
  }

  settleApproval(taskId: string, token: string, at: Date): Promise<void> {
    return this.approvalClaims.settle(taskId, token, at);
  }

  async clear(): Promise<void> {
    this.records.clear();
    this.approvalClaims = memoryApprovalClaims();
  }
}

export interface SchedulerOptions {
  maxConcurrent: number;
  maxQueued: number;
  maxConcurrentPerRepository: number;
}

/**
 * The limits one job was submitted under.
 *
 * Carried per job rather than fixed on the scheduler, because they come from settings that change
 * while the process runs: a job queued under the old limit keeps it, and the next one is held to the
 * new one, with no restart and no scheduler to rebuild.
 */
export interface ScheduleLimits {
  /** How many jobs may run at once when this one starts. Replaces the scheduler's own ceiling. */
  maxConcurrent?: number;
  /** At most `maxConcurrent` jobs sharing `key` run at once: one organization's own, lower ceiling. */
  group?: { key: string; maxConcurrent: number };
}

export interface SchedulerSnapshot {
  active: number;
  queued: number;
  capacity: number;
}

export class TaskQueueQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskQueueQuotaError';
  }
}

interface QueuedJob {
  repository: string;
  limits: ScheduleLimits;
  start: () => Promise<void>;
}

/** Bounded FIFO scheduler with separate per-repository and per-group fairness quotas. */
export class TaskScheduler {
  private active = 0;
  private readonly activeByRepository = new Map<string, number>();
  private readonly activeByGroup = new Map<string, number>();
  private readonly queue: QueuedJob[] = [];

  constructor(private readonly options: SchedulerOptions) {
    assertPositiveInteger(options.maxConcurrent, 'maxConcurrent');
    assertPositiveInteger(options.maxQueued, 'maxQueued');
    assertPositiveInteger(options.maxConcurrentPerRepository, 'maxConcurrentPerRepository');
  }

  schedule<T>(repository: string, run: () => Promise<T>, limits: ScheduleLimits = {}): Promise<T> {
    if (limits.maxConcurrent !== undefined)
      assertPositiveInteger(limits.maxConcurrent, 'maxConcurrent');
    if (limits.group) assertPositiveInteger(limits.group.maxConcurrent, 'group.maxConcurrent');
    if (this.queue.length >= this.options.maxQueued && !this.canStart({ repository, limits }))
      throw new TaskQueueQuotaError('Task queue capacity is exhausted');
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        repository,
        limits,
        start: async () => {
          try {
            resolve(await run());
          } catch (error) {
            reject(error);
          }
        },
      });
      this.drain();
    });
  }

  snapshot(): SchedulerSnapshot {
    return {
      active: this.active,
      queued: this.queue.length,
      capacity: this.options.maxConcurrent,
    };
  }

  /**
   * Whether a job with these limits would start synchronously in {@link drain}.
   *
   * Only jobs without immediate capacity occupy the queue, so `maxQueued` must bound exactly those:
   * a job blocked by its repository or group quota counts against the queue even while global
   * capacity is free, otherwise blocked submissions could grow the queue without limit.
   */
  private canStart(job: Pick<QueuedJob, 'repository' | 'limits'>): boolean {
    const { group } = job.limits;
    return (
      this.active < (job.limits.maxConcurrent ?? this.options.maxConcurrent) &&
      (this.activeByRepository.get(job.repository) ?? 0) <
        this.options.maxConcurrentPerRepository &&
      (!group || (this.activeByGroup.get(group.key) ?? 0) < group.maxConcurrent)
    );
  }

  private drain(): void {
    for (;;) {
      const index = this.queue.findIndex((job) => this.canStart(job));
      if (index < 0) return;
      const [job] = this.queue.splice(index, 1);
      if (!job) return;
      this.active += 1;
      increment(this.activeByRepository, job.repository);
      if (job.limits.group) increment(this.activeByGroup, job.limits.group.key);
      void job.start().finally(() => {
        this.active -= 1;
        decrement(this.activeByRepository, job.repository);
        if (job.limits.group) decrement(this.activeByGroup, job.limits.group.key);
        this.drain();
      });
    }
  }
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function decrement(counts: Map<string, number>, key: string): void {
  const remaining = (counts.get(key) ?? 1) - 1;
  if (remaining === 0) counts.delete(key);
  else counts.set(key, remaining);
}

/**
 * The record a store keeps for `task`: redacted, then parsed by the same reader every read uses.
 *
 * A record that does not parse is refused with the failing fields named, never their values. A
 * malformed subject is dropped and reported, so a display field never fails a Task.
 */
function sanitizeTask(
  key: string,
  task: StoredTask,
  secrets: readonly string[],
  report: StoredTaskReporter,
): StoredTask {
  const read = parseStoredTask(redactDeep(task, secrets));
  if (read._tag === 'Refused')
    throw new Error(
      `Refusing to persist an invalid task record: ${describeProblems(read.problems)}`,
    );
  if (read.dropped.length > 0) report({ _tag: 'Dropped', key, problems: read.dropped });
  return read.task;
}

/** The Task a stored record holds, or undefined. Anything it could not read is reported. */
function readStoredTask(
  key: string,
  value: unknown,
  report: StoredTaskReporter,
): StoredTask | undefined {
  if (value === null || value === undefined) return undefined;
  const read = parseStoredTask(value);
  if (read._tag === 'Refused') {
    report({ _tag: 'Refused', key, problems: read.problems });
    return undefined;
  }
  if (read.dropped.length > 0) report({ _tag: 'Dropped', key, problems: read.dropped });
  return read.task;
}

/** Redact every string in a JSON-serialisable value before it is persisted. */
function redactDeep(value: unknown, secrets: readonly string[]): unknown {
  const serialized = JSON.stringify(value ?? null, (_key, entry: unknown) =>
    typeof entry === 'string' ? redactSecrets(entry, secrets) : entry,
  );
  return JSON.parse(serialized) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
}
