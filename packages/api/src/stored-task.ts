import { checkKinds } from '@code-zero/shared';
import { z } from 'zod';

import type { StoredTask } from './control-plane.js';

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

const subject = z.discriminatedUnion('_tag', [
  z.object({
    _tag: z.literal('PullRequest'),
    provider: z.string(),
    owner: z.string(),
    repo: z.string(),
    number: z.number(),
    details: z.object({ title: z.string(), author: z.string(), url: z.string() }).nullable(),
  }),
  z.object({
    _tag: z.literal('Issue'),
    owner: z.string(),
    repo: z.string(),
    number: z.number(),
    title: z.string(),
    url: z.string(),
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
  subject: subject.exactOptional(),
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

/**
 * A persisted Task record, parsed into a {@link StoredTask}, or undefined when it is not one.
 *
 * The only reader of persisted Tasks: both stores read through it, and every write passes through
 * it before it lands. It reads every shape written since the store existed. A Task stored before
 * the Findings list holds one `finding` that carries its own change risk; it reads as a list of
 * that one Finding, with no location. A Check stored without a kind reads as `kind: null`. A Task
 * stored before its Mode was recorded takes the Mode its evidence names. A missing pull request,
 * issue or diff base reads as absent.
 *
 * A field that is present but malformed refuses the whole record, so no reader trusts a part of
 * a record that does not parse.
 */
export function parseStoredTask(value: unknown): StoredTask | undefined {
  const parsed = storedTask.safeParse(value);
  if (!parsed.success) return undefined;
  const task = parsed.data;
  const mode = task.mode ?? task.evidence?.mode;
  return mode === undefined ? task : { ...task, mode };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
