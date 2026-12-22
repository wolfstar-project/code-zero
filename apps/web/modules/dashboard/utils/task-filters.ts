import type { TaskListWireInput } from '@code-zero/api';

/** What the Tasks page filters by: `tasks.list` without its page size. */
// `tasks.list` takes a bare call too, so its input type admits `undefined`.
export type TaskFilters = Omit<NonNullable<TaskListWireInput>, 'limit'>;

/**
 * A route query as `vue-router` gives it (`LocationQuery`), typed structurally: this file sits
 * outside every Nuxt tsconfig and takes no import from the router.
 */
type QueryInput = Readonly<Record<string, string | null | readonly (string | null)[] | undefined>>;

/** What `queryFromTaskFilters` hands back to `router.push` (`LocationQueryRaw`). */
export type QueryOutput = Record<string, string | string[]>;

type Status = Extract<TaskFilters['status'], string>;
type Mode = Extract<TaskFilters['mode'], string>;

/** Every value, once. A type error here means `tasks.list` gained or lost a value. */
const STATUSES = {
  queued: true,
  running: true,
  completed: true,
  'needs-human': true,
  failed: true,
} satisfies Record<Status, true>;
const MODES = { observe: true, suggest: true, fix: true, autonomous: true } satisfies Record<
  Mode,
  true
>;

/** The server limits, so a URL the server would refuse never leaves the page. */
const MAX_REPOSITORY_LENGTH = 256;
const MAX_CURSOR_LENGTH = 200;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

/** The values the filter offers, in the order the page lists them. */
// oxlint-disable-next-line no-unsafe-type-assertion -- the keys of an exhaustive record
export const taskStatuses = Object.keys(STATUSES) as Status[];
// oxlint-disable-next-line no-unsafe-type-assertion -- the keys of an exhaustive record
export const taskModes = Object.keys(MODES) as Mode[];

const isStatus = (value: string): value is Status => Object.hasOwn(STATUSES, value);
const isMode = (value: string): value is Mode => Object.hasOwn(MODES, value);

/** Every string of a query value, in order; a bare `?key` (null) says nothing. */
function strings(value: QueryInput[string]): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is string => typeof item === 'string');
}

function first(value: QueryInput[string]): string | undefined {
  return strings(value)[0];
}

function pickAll<Value extends string>(
  value: QueryInput[string],
  isValue: (candidate: string) => candidate is Value,
): Value[] {
  return [...new Set(strings(value).filter(isValue))];
}

/** A local calendar day, or null for text that is not a real date (`2026-02-30`). */
function parseDay(value: string | undefined): { year: number; month: number; day: number } | null {
  const match = value === undefined ? null : DAY.exec(value);
  if (match === null) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const real =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return real ? { year, month, day } : null;
}

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** The URL form of a local day, `YYYY-MM-DD`. */
function formatDay(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/**
 * The filters a URL query names. Invalid values drop out, so a hand-edited URL never reaches the
 * server as a request it would refuse.
 *
 * Query names: `repository`, `state` and `mode` (each repeatable except `repository`), `from` and
 * `to` (`YYYY-MM-DD`, local days) and `after` (the cursor). `from` becomes `createdFrom`, the
 * start of that local day, and `to` becomes `createdTo`, the end of that local day, both through
 * `toISOString()`. A range that ends before it starts is dropped whole.
 */
export function taskFiltersFromQuery(query: QueryInput): TaskFilters {
  const filters: TaskFilters = {};

  const repository = first(query.repository)?.trim();
  if (repository !== undefined && repository !== '' && repository.length <= MAX_REPOSITORY_LENGTH)
    filters.repository = repository;

  const status = pickAll(query.state, isStatus);
  if (status.length > 0) filters.status = status;
  const mode = pickAll(query.mode, isMode);
  if (mode.length > 0) filters.mode = mode;

  const from = parseDay(first(query.from));
  const to = parseDay(first(query.to));
  const createdFrom =
    from === null ? undefined : new Date(from.year, from.month - 1, from.day, 0, 0, 0, 0);
  const createdTo =
    to === null ? undefined : new Date(to.year, to.month - 1, to.day, 23, 59, 59, 999);
  const reversed = createdFrom !== undefined && createdTo !== undefined && createdFrom > createdTo;
  if (!reversed) {
    if (createdFrom !== undefined) filters.createdFrom = createdFrom.toISOString();
    if (createdTo !== undefined) filters.createdTo = createdTo.toISOString();
  }

  const after = first(query.after);
  if (after !== undefined && after !== '' && after.length <= MAX_CURSOR_LENGTH)
    filters.cursor = after;

  return filters;
}

const asList = <Value extends string>(value: Value | Value[] | undefined): Value[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** The URL query of a set of filters; only filters that are set appear. The inverse of the above. */
export function queryFromTaskFilters(filters: TaskFilters): QueryOutput {
  const query: QueryOutput = {};
  if (filters.repository !== undefined) query.repository = filters.repository;
  const status = asList(filters.status);
  if (status.length > 0) query.state = status;
  const mode = asList(filters.mode);
  if (mode.length > 0) query.mode = mode;
  if (filters.createdFrom !== undefined) query.from = formatDay(new Date(filters.createdFrom));
  if (filters.createdTo !== undefined) query.to = formatDay(new Date(filters.createdTo));
  if (filters.cursor !== undefined) query.after = filters.cursor;
  return query;
}

/**
 * The URL query with one day bound set (an empty day clears it). A day that crosses the other
 * bound moves that bound to the same day, so the range stays valid and the page never drops it.
 */
export function withDay(query: QueryOutput, key: 'from' | 'to', day: string): QueryOutput {
  const next: QueryOutput = { ...query };
  if (day === '') {
    delete next[key];
    return next;
  }
  next[key] = day;
  const otherKey = key === 'from' ? 'to' : 'from';
  const other = next[otherKey];
  // `YYYY-MM-DD` sorts as text.
  if (typeof other === 'string') {
    const crossed = key === 'from' ? day > other : day < other;
    if (crossed) next[otherKey] = day;
  }
  return next;
}
