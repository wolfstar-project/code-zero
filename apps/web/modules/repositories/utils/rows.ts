import type { DashboardTask, InstallationView, SelectedRepositoryView } from '@code-zero/api';

/** One line of the Repositories table. */
export interface RepositoryRow {
  id: string;
  /** `owner/name`, as the provider spells it. */
  name: string;
  mode: 'observe' | 'suggest';
  lastTask: { id: string; updatedAt: string } | null;
  tasksThisWeek: number;
  installation: 'active' | 'suspended' | 'missing';
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The key a repository and a Task subject share. Case never tells two repositories apart. */
function repositoryKey(owner: string, name: string): string {
  return `${owner}/${name}`.toLowerCase();
}

/**
 * Tasks match a repository by `subject.owner/subject.repo`, ignoring case as the server does; a
 * Task without a subject matches none.
 */
export function repositoryRows(input: {
  repositories: readonly SelectedRepositoryView[];
  installations: readonly InstallationView[];
  tasks: readonly DashboardTask[];
  now: Date;
}): RepositoryRow[] {
  const since = input.now.getTime() - WEEK_MS;
  const tasksByRepository = new Map<string, DashboardTask[]>();
  for (const task of input.tasks) {
    if (task.subject === undefined) continue;
    const key = repositoryKey(task.subject.owner, task.subject.repo);
    tasksByRepository.set(key, [...(tasksByRepository.get(key) ?? []), task]);
  }

  return (
    input.repositories
      .map((repository): RepositoryRow => {
        const tasks = tasksByRepository.get(repositoryKey(repository.owner, repository.name)) ?? [];
        const last = tasks.reduce<DashboardTask | null>(
          (latest, task) =>
            latest === null || Date.parse(task.updatedAt) > Date.parse(latest.updatedAt)
              ? task
              : latest,
          null,
        );
        return {
          id: repository.id,
          name: `${repository.owner}/${repository.name}`,
          mode: repository.mode,
          lastTask: last === null ? null : { id: last.id, updatedAt: last.updatedAt },
          tasksThisWeek: tasks.filter((task) => Date.parse(task.createdAt) >= since).length,
          installation: installationState(
            input.installations.find(({ id }) => id === repository.installationId),
          ),
        };
      })
      // oxlint-disable-next-line unicorn/no-array-sort -- `toSorted` is outside this folder's `lib`; the array is the fresh result of `map`
      .sort((a, b) => a.name.localeCompare(b.name))
  );
}

function installationState(
  installation: InstallationView | undefined,
): RepositoryRow['installation'] {
  if (installation === undefined) return 'missing';
  return installation.suspended ? 'suspended' : 'active';
}
