import type { TaskEvent, TaskResult } from '@code-zero/shared';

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
}

/** One Task as `tasks.get` answers it. Grows past {@link DashboardTask} as the Task page does. */
export interface TaskDetail extends DashboardTask {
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
