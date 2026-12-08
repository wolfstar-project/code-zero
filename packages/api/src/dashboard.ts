import { checkOutcome, findingForVerdict } from '@code-zero/shared';

import type { DecisionAccess } from './approval-access.js';
import type { StoredTask } from './control-plane.js';
import type { TaskFileChange } from './file-changes.js';
import { mayReadTask, type TaskScope } from './task-access.js';
import type { DashboardOverview, DashboardTask, TaskDetail } from './types.js';

export type {
  DashboardOverview,
  DashboardTask,
  TaskDetail,
  TaskDetailCheck,
  TaskDetailResult,
  TaskSubject,
} from './types.js';

/**
 * A stored Task as a reader receives it.
 *
 * Built field by field rather than by removing fields, so a field added to {@link StoredTask}
 * later stays on the server until someone decides a reader is owed it. The evidence bundle and the
 * changed-file snapshot never leave: publication reads them, the dashboard does not, and the
 * snapshot holds the verified contents of a repository that may be private. `tasks.get` sends a
 * redacted text view of the snapshot instead (see `taskFileChanges`).
 */
export function toDashboardTask(task: StoredTask): DashboardTask {
  return {
    id: task.id,
    repository: task.repository,
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    events: task.events,
    ...(task.result === undefined ? {} : { result: task.result }),
    ...(task.approval === undefined ? {} : { approval: task.approval }),
    ...(task.organizationId === undefined ? {} : { organizationId: task.organizationId }),
    ...(task.mode === undefined ? {} : { mode: task.mode }),
    ...(task.subject === undefined ? {} : { subject: task.subject }),
  };
}

/**
 * A stored Task as `tasks.get` answers it.
 *
 * The values the Task page derives are decided here, on the server, so the browser never repeats
 * the rule: each Check carries its outcome, and the detail names the Finding that carries the
 * verdict.
 */
export function toTaskDetail(
  task: StoredTask,
  access: { decision: DecisionAccess; fileChanges: TaskFileChange[] },
): TaskDetail {
  const { result, ...summary } = toDashboardTask(task);
  return {
    ...summary,
    ...(result === undefined
      ? {}
      : {
          result: {
            ...result,
            checks: result.checks.map((check) => ({ ...check, outcome: checkOutcome(check) })),
          },
        }),
    primaryFindingId:
      result === undefined
        ? null
        : (findingForVerdict(result.findings, result.verdict)?.id ?? null),
    decision: access.decision,
    fileChanges: access.fileChanges,
  };
}

/**
 * The dashboard overview of the Tasks `scope` may read: the Tasks themselves and the counters.
 *
 * The only overview there is. Every counter is computed after the scope filter, so a count never
 * reveals work the caller may not see.
 */
export function scopedOverview(scope: TaskScope, tasks: readonly StoredTask[]): DashboardOverview {
  const visible = tasks.filter((task) => mayReadTask(scope, task));
  return {
    tasks: visible.map(toDashboardTask),
    active: visible.filter((task) => task.status === 'running').length,
    queued: visible.filter((task) => task.status === 'queued').length,
    awaitingApproval: visible.filter(
      (task) => task.status === 'needs-human' && task.approval === undefined,
    ).length,
    totalTokens: visible.reduce((total, task) => total + (task.result?.usage.totalTokens ?? 0), 0),
    costUsd: visible.reduce((total, task) => total + (task.result?.usage.costUsd ?? 0), 0),
  };
}
