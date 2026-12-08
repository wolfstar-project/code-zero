import { describe, expect, it } from 'vitest';

import { pageTasks, taskListInput, type TaskListWireInput } from './task-query.js';
import type { DashboardTask, TaskSubject } from './types.js';

const T1 = '2026-08-09T10:00:00.000Z';
const T2 = '2026-08-09T11:00:00.000Z';
const T3 = '2026-08-09T12:00:00.000Z';
const START = Date.parse(T1);

function task(id: string, overrides: Partial<DashboardTask> = {}): DashboardTask {
  return {
    id,
    repository: 'acme/app',
    status: 'completed',
    createdAt: T1,
    updatedAt: T1,
    events: [],
    ...overrides,
  };
}

function pullRequest(owner: string, repo: string): TaskSubject {
  return { _tag: 'PullRequest', provider: 'github', owner, repo, number: 7, details: null };
}

function issue(owner: string, repo: string): TaskSubject {
  return {
    _tag: 'Issue',
    owner,
    repo,
    number: 3,
    title: 'Crash on start',
    url: `https://github.com/${owner}/${repo}/issues/3`,
  };
}

/**
 * `count` Tasks, `cz_000` the oldest. Every two share a creation minute, so ties are ordered by
 * id. Shuffled, so only the page order can put them newest first.
 */
function tasksCreatedAtMinutes(count: number): DashboardTask[] {
  const created = Array.from({ length: count }, (_, index) =>
    task(`cz_${String(index).padStart(3, '0')}`, {
      createdAt: new Date(START + Math.floor((index + 1) / 2) * 60_000).toISOString(),
    }),
  );
  return [
    ...created.filter((_, index) => index % 2 === 1),
    ...created.filter((_, index) => index % 2 === 0),
  ];
}

/** Newest first means the highest index first: a later minute, or the same minute and a larger id. */
function idsNewestFirst(tasks: readonly DashboardTask[]): string[] {
  return tasks.map((each) => each.id).toSorted((a, b) => b.localeCompare(a));
}

function parse(input: unknown) {
  return taskListInput.parse(input);
}

function ids(tasks: readonly DashboardTask[], input: unknown): string[] {
  return pageTasks(tasks, parse(input)).tasks.map((each) => each.id);
}

describe('pageTasks', () => {
  it('pages 50 Tasks at a time with a cursor, newest first, with no repeat', () => {
    const all = tasksCreatedAtMinutes(120);
    const first = pageTasks(all, parse({}));
    const second = pageTasks(all, parse({ cursor: first.nextCursor! }));
    const third = pageTasks(all, parse({ cursor: second.nextCursor! }));
    expect([first, second, third].map((page) => page.tasks.length)).toEqual([50, 50, 20]);
    expect(third.nextCursor).toBeNull();
    expect([...first.tasks, ...second.tasks, ...third.tasks].map((each) => each.id)).toEqual(
      idsNewestFirst(all),
    );
  });

  it('answers the first page for a bare call', () => {
    const all = tasksCreatedAtMinutes(60);
    const page = pageTasks(all, parse(undefined));
    expect(page.tasks.map((each) => each.id)).toEqual(idsNewestFirst(all).slice(0, 50));
    expect(page.nextCursor).toBe(`${page.tasks[49]!.createdAt}|${page.tasks[49]!.id}`);
  });

  it('answers no cursor when the last page is exactly full', () => {
    const all = tasksCreatedAtMinutes(4);
    const first = pageTasks(all, parse({ limit: 2 }));
    const second = pageTasks(all, parse({ limit: 2, cursor: first.nextCursor! }));
    expect(second.tasks).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
  });

  it('filters by repository, status, Mode and creation range', () => {
    const tasks = [
      task('cz_pr', { subject: pullRequest('acme', 'app'), mode: 'fix', createdAt: T1 }),
      // An issue Task stores its checkout's directory name; its subject names the repository.
      task('cz_issue', {
        repository: 'checkout',
        subject: issue('acme', 'app'),
        status: 'failed',
        mode: 'observe',
        createdAt: T2,
      }),
      // A Task created through `tasks.create` has no subject; its label is all it has.
      task('cz_cli', { repository: 'app', status: 'queued', mode: 'fix', createdAt: T3 }),
      task('cz_other', {
        repository: 'acme/web',
        subject: pullRequest('acme', 'web'),
        createdAt: T2,
      }),
    ];
    expect(ids(tasks, { repository: 'Acme/App' })).toEqual(['cz_issue', 'cz_pr']);
    expect(ids(tasks, { repository: 'app' })).toEqual(['cz_cli']);
    expect(ids(tasks, { status: ['failed', 'queued'] })).toEqual(['cz_cli', 'cz_issue']);
    expect(ids(tasks, { mode: ['fix'] })).toEqual(['cz_cli', 'cz_pr']);
    expect(ids(tasks, { createdFrom: T2, createdTo: T2 })).toEqual(['cz_other', 'cz_issue']);
    expect(ids(tasks, { createdFrom: T2 })).toEqual(['cz_cli', 'cz_other', 'cz_issue']);
    expect(ids(tasks, { createdTo: T1 })).toEqual(['cz_pr']);
    expect(
      ids(tasks, { repository: 'acme/app', mode: ['fix', 'observe'], status: ['failed'] }),
    ).toEqual(['cz_issue']);
  });

  it('accepts one value and query-string text, as the REST transport sends them', () => {
    expect(parse({ status: 'queued', mode: 'fix', limit: '20' })).toEqual({
      status: ['queued'],
      mode: ['fix'],
      limit: 20,
    });
  });

  it('continues after a cursor whose Task no longer matches the filter', () => {
    const all = tasksCreatedAtMinutes(6);
    const marked = all.map((each) =>
      task(each.id, {
        createdAt: each.createdAt,
        status: ['cz_005', 'cz_003', 'cz_001'].includes(each.id) ? 'completed' : 'failed',
      }),
    );
    const first = pageTasks(marked, parse({ limit: 1 }));
    expect(first.tasks.map((each) => each.id)).toEqual(['cz_005']);
    expect(ids(marked, { status: ['failed'], cursor: first.nextCursor! })).toEqual([
      'cz_004',
      'cz_002',
      'cz_000',
    ]);
    // A cursor is a position, not a lookup: it holds after its Task is gone.
    const gone = marked.filter((each) => each.id !== 'cz_005');
    expect(ids(gone, { cursor: first.nextCursor! })).toEqual([
      'cz_004',
      'cz_003',
      'cz_002',
      'cz_001',
      'cz_000',
    ]);
  });

  it('keeps Tasks with no recorded Mode out of a Mode filter', () => {
    const tasks = [task('cz_unknown'), task('cz_observe', { mode: 'observe' })];
    expect(ids(tasks, { mode: ['observe', 'suggest', 'fix', 'autonomous'] })).toEqual([
      'cz_observe',
    ]);
    expect(ids(tasks, {})).toEqual(['cz_unknown', 'cz_observe']);
  });
});

describe('taskListInput', () => {
  it("takes the previous page's nextCursor as the caller sends it", () => {
    const tasks = [task('cz_1', { createdAt: T1 }), task('cz_2', { createdAt: T2 })];
    const first = pageTasks(tasks, taskListInput.parse({ limit: 1 }));
    // The string a client holds from the previous answer, with no decoding on its side.
    const wire: TaskListWireInput = {
      limit: 1,
      ...(first.nextCursor ? { cursor: first.nextCursor } : {}),
    };

    const second = pageTasks(tasks, taskListInput.parse(wire));

    expect(second.tasks.map((entry) => entry.id)).toEqual(['cz_1']);
    expect(second.nextCursor).toBeNull();
  });

  it('refuses a range whose start is after its end', () => {
    expect(taskListInput.safeParse({ createdFrom: T2, createdTo: T1 }).success).toBe(false);
  });

  it.each([
    '',
    'cz_1',
    `${T1}|`,
    'yesterday|cz_1',
    `${T1}|${'x'.repeat(129)}`,
    `${T1}|cz_1|${'x'.repeat(300)}`,
  ])('refuses a malformed cursor: %j', (cursor) => {
    expect(taskListInput.safeParse({ cursor }).success).toBe(false);
  });

  it.each([
    { limit: 0 },
    { limit: 101 },
    { limit: 2.5 },
    { limit: 'ten' },
    { limit: '0' },
    { limit: '101' },
    { repository: '' },
    { repository: 'x'.repeat(257) },
    { status: [] },
    { status: ['paused'] },
    { mode: ['reckless'] },
    { createdFrom: '2026-08-09' },
  ])('refuses a limit, a filter or a date outside its bounds: %j', (input) => {
    expect(taskListInput.safeParse(input).success).toBe(false);
  });
});
