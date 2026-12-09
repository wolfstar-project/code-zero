import type { DashboardTask, TaskSubject } from '@code-zero/api';
import type { CheckResult, Finding } from '@code-zero/shared';

// `utils/` sits outside every Nuxt tsconfig, so the type-aware lint falls back to a library that
// lacks `Array#toSorted`. Both sorts below work on a copy.
const byUpdatedAt = (a: DashboardTask, b: DashboardTask): number =>
  Date.parse(a.updatedAt) - Date.parse(b.updatedAt);

/** `needs-human` without an Approval, oldest `updatedAt` first. */
export function inboxTasks(tasks: readonly DashboardTask[]): DashboardTask[] {
  return (
    tasks
      .filter((task) => task.status === 'needs-human' && task.approval === undefined)
      // oxlint-disable-next-line unicorn/no-array-sort -- sorts the filtered copy; see above
      .sort(byUpdatedAt)
  );
}

/** Newest `updatedAt` first, at most `limit` (the Inbox passes 20). */
export function recentTasks(tasks: readonly DashboardTask[], limit: number): DashboardTask[] {
  // oxlint-disable-next-line unicorn/no-array-sort, e18e/prefer-array-to-sorted -- see above
  return [...tasks].sort((a, b) => byUpdatedAt(b, a)).slice(0, limit);
}

/**
 * Mirrors `checkOutcome` from @code-zero/shared: exit code 0 passes. Only for overview rows:
 * `DashboardTask` Checks carry no outcome. `tasks.get` answers `TaskDetailCheck.outcome`; use that.
 * Not imported: the shared index pulls `node:crypto` into the client bundle.
 */
export function checkPassed(check: Pick<CheckResult, 'exitCode'>): boolean {
  return check.exitCode === 0;
}

/** Counts `outcome` when the server sent it (`TaskDetailCheck`), else `checkPassed`. */
export function checkTally(
  checks: readonly (CheckResult & { readonly outcome?: 'pass' | 'fail' })[],
): { passed: number; failed: number } | null {
  if (checks.length === 0) return null;
  const passed = checks.filter((check) =>
    check.outcome === undefined ? checkPassed(check) : check.outcome === 'pass',
  ).length;
  return { passed, failed: checks.length - passed };
}

export function findingTally(
  findings: readonly Finding[],
): Record<'accepted' | 'rejected' | 'inconclusive', number> {
  const tally = { accepted: 0, rejected: 0, inconclusive: 0 };
  for (const finding of findings) tally[finding.verdict] += 1;
  return tally;
}

/** `#482 Refresh tokens…` from a pull request, `issue #12 …` from an issue, null without a subject. */
export function subjectLine(
  subject: TaskSubject | undefined,
): { kind: 'pull-request' | 'issue'; number: number; title: string | null } | null {
  if (subject === undefined) return null;
  return subject._tag === 'PullRequest'
    ? { kind: 'pull-request', number: subject.number, title: subject.details?.title ?? null }
    : { kind: 'issue', number: subject.number, title: subject.title };
}

/** Whether the filter text matches the id, the repository, the pull request number or its title. */
export function matchesTask(task: DashboardTask, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  const line = subjectLine(task.subject);
  const haystack = [
    task.id,
    task.repository,
    line === null ? '' : `#${line.number} ${line.title ?? ''}`,
  ];
  return haystack.join(' ').toLowerCase().includes(needle);
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Tokens and spend of Tasks created on the viewer's local day of `now`. */
export function todayUsage(
  tasks: readonly DashboardTask[],
  now: Date,
): { tokens: number; costUsd: number } {
  let tokens = 0;
  let costUsd = 0;
  for (const task of tasks) {
    if (!sameLocalDay(new Date(task.createdAt), now)) continue;
    tokens += task.result?.usage.totalTokens ?? 0;
    costUsd += task.result?.usage.costUsd ?? 0;
  }
  return { tokens, costUsd };
}
