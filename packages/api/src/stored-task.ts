import { checkKinds } from '@code-zero/shared';
import { z } from 'zod';

import type { StoredTask } from './control-plane.js';
import type { TaskSubject } from './types.js';

const runMode = z.enum(['observe', 'suggest', 'fix', 'autonomous']);
const verdict = z.enum(['accepted', 'rejected', 'inconclusive']);
const changeRisk = z.enum(['mechanical', 'behavioral', 'high-impact']);
const terminalState = z.enum(['completed', 'needs-human', 'failed']);
const taskState = z.enum([
  'queued',
  'discovering',
  'understanding',
  'validating',
  'planning',
  'executing',
  'verifying',
  'reviewing',
  'completed',
  'needs-human',
  'failed',
]);

const taskEvent = z.object({
  state: taskState,
  message: z.string(),
  timestamp: z.string(),
  attempt: z.number().exactOptional(),
});

const finding = z.object({
  id: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  confidence: z.number(),
  valid: z.boolean(),
  evidence: z.array(z.string()),
  files: z.array(z.string()),
  // A Finding stored before locations were recorded has none.
  location: z
    .object({ path: z.string(), startLine: z.number(), endLine: z.number() })
    .nullable()
    .default(null),
  verdict,
  rejectionReasons: z.array(z.string()),
});

const check = z.object({
  // A Check stored before kinds were recorded, or with a kind this code does not know, has none.
  kind: z.enum(checkKinds).nullable().catch(null),
  command: z.string(),
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
});

const runner = z.object({
  kind: z.enum(['local', 'container']),
  isolated: z.boolean(),
  writable: z.boolean(),
  network: z.enum(['none', 'restricted', 'full']),
});

/**
 * Before the Findings list a result and an evidence bundle held one `finding`, or null, and that
 * Finding carried the change risk itself. Moves both to where they live now.
 */
function findingsList(value: unknown): unknown {
  if (!isRecord(value) || 'findings' in value) return value;
  const { finding: legacy, ...rest } = value;
  return {
    ...rest,
    findings: legacy === null || legacy === undefined ? [] : [legacy],
    changeRisk: isRecord(legacy) ? legacy.changeRisk : null,
  };
}

const verdictParts = {
  verdict,
  verified: z.boolean(),
  findings: z.array(finding),
  changeRisk: changeRisk.nullable(),
  plan: z.array(z.string()),
  // Absent on a Task stored before issue Tasks existed.
  acceptanceCriteria: z.array(z.string()).default([]),
  checks: z.array(check),
  changedFiles: z.array(z.string()),
  attempts: z.number(),
  runner,
  summary: z.string(),
};

const taskResult = z.preprocess(
  findingsList,
  z.object({
    ...verdictParts,
    id: z.string(),
    state: terminalState,
    events: z.array(taskEvent),
    usage: z.object({
      modelCalls: z.number(),
      inputTokens: z.number(),
      outputTokens: z.number(),
      totalTokens: z.number(),
      latencyMs: z.number(),
      costUsd: z.number(),
      models: z.record(z.string(), z.number()),
    }),
  }),
);

const evidenceBundle = z.preprocess(
  findingsList,
  z.object({
    ...verdictParts,
    taskId: z.string(),
    state: terminalState,
    mode: runMode,
    trigger: z.enum(['feedback', 'proactive', 'issue']),
    source: z.string().nullable(),
    // Absent on a Task stored before issue Tasks existed.
    issue: z
      .object({ owner: z.string(), repo: z.string(), number: z.number() })
      .nullable()
      .default(null),
    transitions: z.array(taskEvent),
  }),
);

/**
 * An `https` URL. The Dashboard renders the link of a pull request or an issue, and any other
 * scheme, such as `javascript:`, could run when someone opens it.
 */
const httpsUrl = z
  .string()
  .refine((value) => URL.canParse(value) && new URL(value).protocol === 'https:');

const subject = z.discriminatedUnion('_tag', [
  z.object({
    _tag: z.literal('PullRequest'),
    provider: z.string(),
    owner: z.string(),
    repo: z.string(),
    number: z.number(),
    details: z.object({ title: z.string(), author: z.string(), url: httpsUrl }).nullable(),
  }),
  z.object({
    _tag: z.literal('Issue'),
    owner: z.string(),
    repo: z.string(),
    number: z.number(),
    title: z.string(),
    url: httpsUrl,
  }),
]);

const storedTask = z.object({
  id: z.string(),
  repository: z.string(),
  status: z.enum(['queued', 'running', 'completed', 'needs-human', 'failed']),
  createdAt: z.string(),
  updatedAt: z.string(),
  events: z.array(taskEvent),
  result: taskResult.exactOptional(),
  approval: z
    .object({
      decision: z.enum(['approved', 'rejected']),
      actor: z.string(),
      comment: z.string().nullable(),
      decidedAt: z.string(),
    })
    .exactOptional(),
  organizationId: z.string().exactOptional(),
  mode: runMode.exactOptional(),
  // Display only, so it is parsed on its own: a malformed subject hides itself, not the Task.
  subject: z.unknown().exactOptional(),
  evidence: evidenceBundle.exactOptional(),
  changedFileSnapshot: z
    .array(
      z.object({
        path: z.string(),
        contentBase64: z.string().nullable(),
        // Absent on a snapshot stored before the base was recorded.
        base: z
          .discriminatedUnion('_tag', [
            z.object({ _tag: z.literal('Absent') }),
            z.object({ _tag: z.literal('Text'), content: z.string() }),
            z.object({ _tag: z.literal('Unavailable'), reason: z.string() }),
          ])
          .exactOptional(),
      }),
    )
    .exactOptional(),
});

/** `T` without `readonly` at any depth, so two types compare by their keys and values only. */
type Writable<T> = T extends readonly (infer Item)[]
  ? Writable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Writable<T[Key]> }
    : T;

/** `true` only when `A` and `B` hold the same keys, optional ones included, at every depth. */
type Same<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the identity check needs it
  (<T>() => T extends Writable<A> ? 1 : 2) extends <T>() => T extends Writable<B> ? 1 : 2
    ? true
    : false;

// Every save passes through `storedTask`, and `z.object` drops each key it does not name. A field
// added to `StoredTask`, `TaskResult` or `EvidenceBundle` but not to the schema would vanish on
// the next save. These two lines fail the type check when the schema and the types drift apart.
true satisfies Same<Omit<z.output<typeof storedTask>, 'subject'>, Omit<StoredTask, 'subject'>>;
true satisfies Same<z.output<typeof subject>, TaskSubject>;

/** One field of a stored record that did not parse: where it is and why, never its value. */
export interface StoredTaskProblem {
  /** The dotted path of the field, such as `status` or `result.checks.0.exitCode`. */
  readonly path: string;
  /** The zod issue code, such as `invalid_value`. */
  readonly code: string;
}

/** What one read of a stored record produced. */
export type StoredTaskRead =
  /** The Task, without the display-only fields listed in `dropped`. */
  | {
      readonly _tag: 'Read';
      readonly task: StoredTask;
      readonly dropped: readonly StoredTaskProblem[];
    }
  /** The record is not a Task this code can trust. A reader treats it as unknown. */
  | { readonly _tag: 'Refused'; readonly problems: readonly StoredTaskProblem[] };

/**
 * A stored record a store could not read in full. It names the storage key and the failing fields,
 * never their values: a record holds code and text of a repository that may be private.
 */
export type StoredTaskReport =
  | {
      readonly _tag: 'Refused';
      readonly key: string;
      readonly problems: readonly StoredTaskProblem[];
    }
  | {
      readonly _tag: 'Dropped';
      readonly key: string;
      readonly problems: readonly StoredTaskProblem[];
    };

/** Where a store sends a {@link StoredTaskReport}. */
export type StoredTaskReporter = (report: StoredTaskReport) => void;

/**
 * One warning line on the server log, with the key and the field paths. The stores use it through
 * {@link reportOnce}, so a record is not reported again on every list.
 */
export function warnStoredTask(report: StoredTaskReport): void {
  const fields = describeProblems(report.problems);
  console.warn(
    report._tag === 'Refused'
      ? `[tasks] ${report.key} is not a Task this version can read, so it is hidden: ${fields}`
      : `[tasks] ${report.key} reads without these fields: ${fields}`,
  );
}

/** How many reported records {@link reportOnce} remembers by default. */
const REPORTED_RECORDS = 4_096;

/**
 * A reporter that passes each report on once.
 *
 * A store lists every record each time the event stream pushes, so without this one unreadable
 * record would fill the log. A report repeats only when the same key fails on other fields, for
 * example after the record changed shape. The memory is bounded: past `capacity` records it
 * forgets the one reported least recently, which may then be reported again.
 */
export function reportOnce(
  report: StoredTaskReporter,
  options: { capacity?: number } = {},
): StoredTaskReporter {
  const capacity = options.capacity ?? REPORTED_RECORDS;
  const reported = new Set<string>();
  return (entry) => {
    const fingerprint = [entry._tag, entry.key, describeProblems(entry.problems)].join('\n');
    if (reported.delete(fingerprint)) {
      reported.add(fingerprint);
      return;
    }
    reported.add(fingerprint);
    if (reported.size > capacity) {
      const oldest = reported.values().next().value;
      if (oldest !== undefined) reported.delete(oldest);
    }
    report(entry);
  };
}

/** `status (invalid_value), result.checks.0.exitCode (invalid_type)`. */
export function describeProblems(problems: readonly StoredTaskProblem[]): string {
  return problems.map((problem) => `${problem.path} (${problem.code})`).join(', ');
}

/**
 * A persisted Task record, parsed into a {@link StoredTask}.
 *
 * The only reader of persisted Tasks: both stores read through it, and every write passes through
 * it before it lands. It reads every shape written since the store existed. A Task stored before
 * the Findings list holds one `finding` that carries its own change risk; it reads as a list of
 * that one Finding, with no location. A Check stored without a kind reads as `kind: null`. A Task
 * stored before its Mode was recorded takes the Mode its evidence names. A missing pull request,
 * issue or diff base reads as absent.
 *
 * A malformed field refuses the whole record, so no reader trusts a part of a record that does not
 * parse. The subject is the exception: it is only shown, so a malformed one, or one whose link is
 * not `https`, is dropped and the Task still reads.
 */
export function parseStoredTask(value: unknown): StoredTaskRead {
  const parsed = storedTask.safeParse(value);
  if (!parsed.success) return { _tag: 'Refused', problems: problemsOf(parsed.error.issues) };
  const { subject: storedSubject, ...task } = parsed.data;
  const mode = task.mode ?? task.evidence?.mode;
  const base: StoredTask = mode === undefined ? task : { ...task, mode };
  if (storedSubject === undefined) return { _tag: 'Read', task: base, dropped: [] };
  const recorded = subject.safeParse(storedSubject);
  if (!recorded.success)
    return {
      _tag: 'Read',
      task: base,
      dropped: problemsOf(recorded.error.issues, ['subject']),
    };
  return { _tag: 'Read', task: { ...base, subject: recorded.data }, dropped: [] };
}

function problemsOf(
  issues: readonly z.core.$ZodIssue[],
  prefix: readonly PropertyKey[] = [],
): StoredTaskProblem[] {
  return issues.map((issue) => ({
    path: [...prefix, ...issue.path].map(String).join('.') || '(record)',
    code: issue.code,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
