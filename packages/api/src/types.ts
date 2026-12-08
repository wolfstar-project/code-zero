import type { CheckResult, RunMode, TaskEvent, TaskResult } from '@code-zero/shared';
import type { ChangeRequestDetails } from '@code-zero/source-control';

import type { DecisionAccess } from './approval-access.js';
import type { TaskFileChange } from './file-changes.js';

export type ControlPlaneTaskStatus = 'queued' | 'running' | 'completed' | 'needs-human' | 'failed';
export type ApprovalDecision = 'approved' | 'rejected';

export interface TaskApproval {
  decision: ApprovalDecision;
  actor: string;
  comment: string | null;
  decidedAt: string;
}

/**
 * The pull request or GitHub issue a Task works on, recorded when the Task is created.
 *
 * A Task created through the API (`tasks.create`) works on a checkout, not on either, so it has
 * none.
 */
export type TaskSubject =
  | {
      readonly _tag: 'PullRequest';
      /** The source-control provider, such as `github` or `gitlab`. */
      readonly provider: string;
      readonly owner: string;
      readonly repo: string;
      readonly number: number;
      /** Null when the delivery did not carry the title, the author and the link. */
      readonly details: ChangeRequestDetails | null;
    }
  | {
      readonly _tag: 'Issue';
      readonly owner: string;
      readonly repo: string;
      readonly number: number;
      readonly title: string;
      readonly url: string;
    };

export interface DashboardTask {
  id: string;
  repository: string;
  status: ControlPlaneTaskStatus;
  createdAt: string;
  updatedAt: string;
  events: TaskEvent[];
  result?: TaskResult;
  approval?: TaskApproval;
  /**
   * The organization the run was started for on the managed cloud, fixed when it was created.
   *
   * Anything later done about this task — deciding it, retrying it — answers to this organization,
   * not to whichever one the session that comes back has selected by then. Absent on a self-hosted
   * deployment and for work the deployment started itself.
   */
  organizationId?: string;
  /**
   * The Mode the Task was created with. A Task stored before it was recorded takes the Mode of its
   * evidence, and has none while it never finished.
   */
  mode?: RunMode;
  /** What the Task works on. Absent for a Task created through the API, and on older Tasks. */
  subject?: TaskSubject;
}

/** One Check as `tasks.get` answers it, with its outcome already decided. */
export interface TaskDetailCheck extends CheckResult {
  /** `pass` only for a zero exit code, as `checkOutcome` decides it. */
  outcome: 'pass' | 'fail';
}

/** The result of a Task as `tasks.get` answers it. */
export interface TaskDetailResult extends Omit<TaskResult, 'checks'> {
  checks: TaskDetailCheck[];
}

/** One Task as `tasks.get` answers it. Grows past {@link DashboardTask} as the Task page does. */
export interface TaskDetail extends Omit<DashboardTask, 'result'> {
  result?: TaskDetailResult;
  /**
   * The id of the Finding that leads the Task: the one that carries the verdict, as
   * `findingForVerdict` picks it. Null without one.
   */
  primaryFindingId: string | null;
  /** Whether the caller may decide this Task now, and why not when the answer is no. */
  decision: DecisionAccess;
  /** The proposed fix as a diff, one entry per changed file. Empty when no base was recorded. */
  fileChanges: TaskFileChange[];
}

export interface DashboardOverview {
  tasks: DashboardTask[];
  active: number;
  queued: number;
  awaitingApproval: number;
  totalTokens: number;
  costUsd: number;
}
