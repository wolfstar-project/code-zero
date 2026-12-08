import type { RunMode } from '@code-zero/shared';
import { z } from 'zod';

import { taskIdInput } from './operations.js';
import type { ControlPlaneTaskStatus, DashboardTask } from './types.js';

/** The page size `tasks.list` answers when the caller names none. */
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
/** Longer than any `owner/repo` on a provider, and than a checkout's directory name. */
const MAX_REPOSITORY_LENGTH = 256;
/** A creation time with an offset and nanoseconds, the separator, and the longest Task id. */
const MAX_CURSOR_LENGTH = 200;
const CURSOR_SEPARATOR = '|';
/**
 * A page size as the REST transport sends it, 1 to 100: every query parameter arrives as text.
 * Kept in step with {@link MAX_PAGE_SIZE}.
 */
const PAGE_SIZE_TEXT = /^(?:[1-9]\d?|100)$/u;

/** Each status once, so a filter naming a status that does not exist fails at the boundary. */
const taskStatus = z.enum({
  queued: 'queued',
  running: 'running',
  completed: 'completed',
  'needs-human': 'needs-human',
  failed: 'failed',
} satisfies { [Status in ControlPlaneTaskStatus]: Status });

const runMode = z.enum({
  observe: 'observe',
  suggest: 'suggest',
  fix: 'fix',
  autonomous: 'autonomous',
} satisfies { [Mode in RunMode]: Mode });

const timestamp = z.iso.datetime({ offset: true });

/** A position in the newest-first order: the creation time and the id of the last Task served. */
export interface TaskCursor {
  /** Milliseconds since the epoch. */
  readonly createdAt: number;
  readonly id: string;
}

function toList<Value>(value: Value | Value[]): Value[] {
  return Array.isArray(value) ? value : [value];
}

/**
 * The input of `tasks.list`.
 *
 * Every filter narrows the Tasks the caller's scope already allows; no filter can widen it, because
 * the router applies the scope before this query. Filters combine with AND. A list filter matches a
 * Task that has any of its values.
 *
 * - `repository` matches the repository a Task works on, ignoring case: `owner/repo` of its
 *   pull request or GitHub issue. A Task with neither, one created through `tasks.create` or stored
 *   before subjects were recorded, matches by its `repository` label. For a Task created through
 *   `tasks.create`, that label is the directory name of its checkout.
 * - `status` and `mode` take one value or several. A Task with no recorded Mode matches no Mode.
 * - `createdFrom` and `createdTo` bound the creation time, both inclusive.
 * - `cursor` is the `nextCursor` of the previous page. It is a position, not a lookup, so it holds
 *   after its Task is gone or stops matching.
 * - `limit` is the page size, 1 to 100, 50 by default.
 *
 * A bare call, with no input at all, answers the first page with no filter.
 */
export const taskListInput = z
  .object({
    repository: z.string().trim().min(1).max(MAX_REPOSITORY_LENGTH).optional(),
    status: z
      .union([taskStatus, z.array(taskStatus).min(1).max(taskStatus.options.length)])
      .transform(toList)
      .optional(),
    mode: z
      .union([runMode, z.array(runMode).min(1).max(runMode.options.length)])
      .transform(toList)
      .optional(),
    createdFrom: timestamp.optional(),
    createdTo: timestamp.optional(),
    cursor: z
      .string()
      .max(MAX_CURSOR_LENGTH)
      .transform((value, context): TaskCursor => {
        const cursor = decodeCursor(value);
        if (cursor !== null) return cursor;
        context.addIssue({ code: 'custom', message: 'Not a cursor this list answered' });
        return z.NEVER;
      })
      .optional(),
    limit: z
      .union([
        z.number().int().min(1).max(MAX_PAGE_SIZE),
        z.string().regex(PAGE_SIZE_TEXT).transform(Number),
      ])
      .default(DEFAULT_PAGE_SIZE),
  })
  .superRefine((input, context) => {
    if (
      input.createdFrom !== undefined &&
      input.createdTo !== undefined &&
      Date.parse(input.createdFrom) > Date.parse(input.createdTo)
    )
      context.addIssue({
        code: 'custom',
        path: ['createdTo'],
        message: 'The range ends before it starts',
      });
  })
  .prefault({});

/** `tasks.list`'s input after parsing: `cursor` decoded, `limit` defaulted. */
export type TaskListInput = z.infer<typeof taskListInput>;

/**
 * `tasks.list`'s input as a caller sends it: `cursor` is the `nextCursor` string of the
 * previous page and `limit` is optional. Type a page's query state with this one.
 */
export type TaskListWireInput = z.input<typeof taskListInput>;

/** One page of `tasks.list`. */
export interface TaskPage {
  tasks: DashboardTask[];
  /** Pass back as `cursor` to read the next, older page. Null on the last page. */
  nextCursor: string | null;
}

/**
 * The page of `tasks` that `query` asks for.
 *
 * Newest `createdAt` first, ties by `id` descending. The cursor is `<createdAt>|<id>` of the last
 * row. The caller passes only the Tasks its scope allows; this function never widens them.
 */
export function pageTasks(tasks: readonly DashboardTask[], query: TaskListInput): TaskPage {
  const { cursor } = query;
  const matching = tasks
    .filter((task) => matches(task, query))
    .filter((task) => cursor === undefined || isOlderThan(task, cursor))
    .toSorted(newestFirst);
  const page = matching.slice(0, query.limit);
  const last = page.at(-1);
  return {
    tasks: page,
    nextCursor:
      matching.length > page.length && last !== undefined
        ? `${last.createdAt}${CURSOR_SEPARATOR}${last.id}`
        : null,
  };
}

function matches(task: DashboardTask, query: TaskListInput): boolean {
  const created = instantOf(task.createdAt);
  return (
    (query.repository === undefined ||
      repositoryOf(task).toLowerCase() === query.repository.toLowerCase()) &&
    (query.status === undefined || query.status.includes(task.status)) &&
    (query.mode === undefined || (task.mode !== undefined && query.mode.includes(task.mode))) &&
    (query.createdFrom === undefined || created >= Date.parse(query.createdFrom)) &&
    (query.createdTo === undefined || created <= Date.parse(query.createdTo))
  );
}

/** The repository a Task works on, as the `repository` filter compares it. */
function repositoryOf(task: DashboardTask): string {
  return task.subject === undefined
    ? task.repository
    : `${task.subject.owner}/${task.subject.repo}`;
}

/** Orders two Tasks newest first, ties by id descending. */
function newestFirst(a: DashboardTask, b: DashboardTask): number {
  if (isOlderThan(a, positionOf(b))) return 1;
  if (isOlderThan(b, positionOf(a))) return -1;
  return 0;
}

/** Whether `task` comes after `position` in the newest-first order. */
function isOlderThan(task: DashboardTask, position: TaskCursor): boolean {
  const created = instantOf(task.createdAt);
  return created < position.createdAt || (created === position.createdAt && task.id < position.id);
}

function positionOf(task: DashboardTask): TaskCursor {
  return { createdAt: instantOf(task.createdAt), id: task.id };
}

/**
 * A stored creation time in milliseconds. Every writer records an ISO timestamp; a value that is
 * not one sorts as the oldest rather than breaking the order.
 */
function instantOf(createdAt: string): number {
  const instant = Date.parse(createdAt);
  return Number.isNaN(instant) ? Number.NEGATIVE_INFINITY : instant;
}

function decodeCursor(value: string): TaskCursor | null {
  const separator = value.indexOf(CURSOR_SEPARATOR);
  if (separator === -1) return null;
  const createdAt = timestamp.safeParse(value.slice(0, separator));
  const id = taskIdInput.safeParse(value.slice(separator + 1));
  if (!createdAt.success || !id.success) return null;
  return { createdAt: Date.parse(createdAt.data), id: id.data };
}
