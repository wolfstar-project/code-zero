import { createHash, randomUUID } from 'node:crypto';

import {
  now,
  redactSecrets,
  secretValuesFromEnvironment,
  type EvidenceBundle,
} from '@code-zero/shared';

import type { DashboardTask } from './types.js';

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
   * Claims the one Approval a Task may have, before it is written. Answers `true` to exactly one
   * caller per Task, across instances, so two people deciding at once cannot both be recorded.
   */
  claimApproval(taskId: string): Promise<boolean>;
  /** Drops an unfinished claim, so a failed write does not leave the Task undecidable. */
  releaseApproval(taskId: string): Promise<void>;
}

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

/** Persists redacted records through Nitro's provider-neutral storage layer. */
export class PersistentTaskStore implements TaskStore {
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly secrets: readonly string[] = secretValuesFromEnvironment(),
  ) {}

  async get(id: string): Promise<StoredTask | undefined> {
    const value = await this.storage.getItem(`${TASK_PREFIX}${id}`);
    return isStoredTask(value) ? value : undefined;
  }

  async list(): Promise<StoredTask[]> {
    const keys = await this.storage.getKeys(TASK_PREFIX);
    const records = await Promise.all(keys.map((key) => this.storage.getItem(key)));
    return records
      .filter(isStoredTask)
      .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async save(task: StoredTask): Promise<void> {
    await this.storage.setItem(`${TASK_PREFIX}${task.id}`, sanitizeTask(task, this.secrets));
  }

  claimApproval(taskId: string): Promise<boolean> {
    return claimOnce(this.storage, approvalStorageKey(taskId), { claimedAt: now() });
  }

  releaseApproval(taskId: string): Promise<void> {
    return releaseClaim(this.storage, approvalStorageKey(taskId));
  }
}

const APPROVAL_PREFIX = 'approvals:';

function approvalStorageKey(taskId: string): string {
  return `${APPROVAL_PREFIX}${taskId}`;
}

/**
 * Write `marker` under `key` only when no record is there yet. Answers whether this caller did.
 *
 * Drivers that expose {@link KeyValueStorage.setItemIfAbsent} make this an atomic conditional
 * create across instances. Drivers without one never get a bare write-then-read (which is
 * last-writer-wins, so a later writer would read back its own token and claim alongside the earlier
 * winner): the claim runs a splitter instead. Each contender first records itself in a contender
 * register, then treats an existing record as a closed door, writes the marker, and owns the key
 * only when the register still holds its own token. Any interleaving that could have produced a
 * second owner is instead observed as a closed door or an overwritten register, so at most one
 * contender ever claims. Under a pathological interleaving of three or more contenders every one
 * may lose, which leaves the marker standing with no owner: the same safe refusal as a claim lost
 * mid-work, never two owners.
 */
export async function claimOnce(
  storage: KeyValueStorage,
  key: string,
  marker: unknown,
): Promise<boolean> {
  if (storage.setItemIfAbsent) return storage.setItemIfAbsent(key, marker);
  // Order is load-bearing: register first, then check the door, then close it, then read the
  // register back. A winner's read-back proves no other contender registered after it; any such
  // contender must have registered before the winner closed the door and would therefore have lost
  // the read-back itself, or registered after and seen the door closed. Two contenders can never
  // both win.
  const token = randomUUID();
  const contenderKey = contenderStorageKey(key);
  await storage.setItem(contenderKey, token);
  const existing = await storage.getItem(key);
  if (existing !== null && existing !== undefined) return false;
  await storage.setItem(key, marker);
  return (await storage.getItem(contenderKey)) === token;
}

/**
 * Drop a claim {@link claimOnce} took, so the next contender may claim again.
 *
 * A driver without `removeItem` cannot drop it, and the claim stands.
 */
async function releaseClaim(storage: KeyValueStorage, key: string): Promise<void> {
  // The contender register goes first so a retry never reads a stale token as its own loss.
  await storage.removeItem?.(contenderStorageKey(key));
  await storage.removeItem?.(key);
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
 * The claim marker is written before the work it guards, through {@link claimOnce}: an atomic
 * conditional create where the driver offers one, and the splitter otherwise. When every
 * contender loses the splitter, the claim reports the standing (unfinished) claim, the same safe
 * refusal as a claim lost mid-run, rather than starting duplicate work.
 */
export class PersistentDeliveryClaimStore implements DeliveryClaimStore {
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly secrets: readonly string[] = secretValuesFromEnvironment(),
  ) {}

  async claim(key: string): Promise<DeliveryClaim> {
    const storageKey = deliveryStorageKey(key);
    const marker: DeliveryClaimRecord = { claimedAt: now(), outcome: null };
    if (await claimOnce(this.storage, storageKey, marker)) return { claimed: true };
    return { claimed: false, outcome: await this.recordedOutcome(storageKey) };
  }

  async complete(key: string, outcome: unknown): Promise<void> {
    const record: DeliveryClaimRecord = {
      claimedAt: now(),
      outcome: redactDeep(outcome, this.secrets),
    };
    await this.storage.setItem(deliveryStorageKey(key), record);
  }

  release(key: string): Promise<void> {
    return releaseClaim(this.storage, deliveryStorageKey(key));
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

/**
 * The splitter's contender register for one claim key.
 *
 * A delivery key ends in a hex digest and a Task id is `cz_` followed by a UUID, so neither key
 * can end in `:contender` and collide with a register.
 */
function contenderStorageKey(storageKey: string): string {
  return `${storageKey}:contender`;
}

function isDeliveryClaimRecord(value: unknown): value is DeliveryClaimRecord {
  return isRecord(value) && typeof value.claimedAt === 'string' && 'outcome' in value;
}

/** In-memory adapter used by embedded callers and tests; production Nitro routes use storage. */
export class MemoryTaskStore implements TaskStore {
  readonly records = new Map<string, StoredTask>();

  async get(id: string): Promise<StoredTask | undefined> {
    const value = this.records.get(id);
    return value ? structuredClone(value) : undefined;
  }

  async list(): Promise<StoredTask[]> {
    return Array.from(this.records.values(), (task) => structuredClone(task)).toSorted(
      (left, right) => right.createdAt.localeCompare(left.createdAt),
    );
  }

  async save(task: StoredTask): Promise<void> {
    this.records.set(task.id, sanitizeTask(task, secretValuesFromEnvironment()));
  }

  /** The Tasks whose Approval is claimed. One process, so a plain set is atomic enough. */
  private readonly approvalClaims = new Set<string>();

  async claimApproval(taskId: string): Promise<boolean> {
    if (this.approvalClaims.has(taskId)) return false;
    this.approvalClaims.add(taskId);
    return true;
  }

  async releaseApproval(taskId: string): Promise<void> {
    this.approvalClaims.delete(taskId);
  }

  async clear(): Promise<void> {
    this.records.clear();
    this.approvalClaims.clear();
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

function sanitizeTask(task: StoredTask, secrets: readonly string[]): StoredTask {
  const value = redactDeep(task, secrets);
  if (!isStoredTask(value)) throw new Error('Refusing to persist an invalid task record');
  return value;
}

/** Redact every string in a JSON-serialisable value before it is persisted. */
function redactDeep(value: unknown, secrets: readonly string[]): unknown {
  const serialized = JSON.stringify(value ?? null, (_key, entry: unknown) =>
    typeof entry === 'string' ? redactSecrets(entry, secrets) : entry,
  );
  return JSON.parse(serialized) as unknown;
}

function isStoredTask(value: unknown): value is StoredTask {
  if (!isRecord(value)) return false;
  const task = value;
  return (
    typeof task.id === 'string' &&
    typeof task.repository === 'string' &&
    typeof task.status === 'string' &&
    typeof task.createdAt === 'string' &&
    typeof task.updatedAt === 'string' &&
    Array.isArray(task.events)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
}
