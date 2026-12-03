import {
  scopedOverview,
  type DashboardOverview,
  type StoredTask,
  type TaskScopeResult,
  type TaskStore,
} from '@code-zero/api';

/** Coalesces a burst of writes into one push. A run records several lifecycle events in a row. */
const PUSH_DELAY_MS = 250;

type TasksListener = (tasks: StoredTask[]) => void;

/** The one thing a broadcaster reads to answer "what changed". Narrow so a test needs no store. */
interface OverviewSource {
  list: TaskStore['list'];
}

/** The one thing a broadcaster listens on. `EventEmitter`, reduced to the method this uses. */
interface ChangeSignal {
  on(event: string, listener: () => void): unknown;
}

/**
 * The store's Tasks as they change, read once per write and shared by every stream.
 *
 * Hands each stream the raw Tasks rather than an overview: every stream belongs to a different
 * session, so each one scopes them itself (see {@link streamMessage}). Nothing here decides who
 * reads what.
 */
export interface TaskBroadcaster {
  /** The Tasks as of right now, for a stream that just connected and has nothing to wait for yet. */
  currentTasks(): Promise<StoredTask[]>;
  /** Registers a stream for every future read. Returns the function that stops it. */
  subscribeTasks(listener: TasksListener): () => void;
}

/**
 * Builds the debounced, shared broadcast described in {@link taskBroadcaster} below.
 *
 * Takes the store and the change signal as parameters rather than reading `taskStore`/
 * `taskChanges` directly, so this stays testable without the ViteHub KV binding those resolve to
 * at runtime — the same reason `observeWrites` in `./store.ts` takes its store as a parameter. The
 * module-level export below is the one real caller; everything here is what a test drives instead.
 */
export function createTaskBroadcaster(
  store: OverviewSource,
  changes: ChangeSignal,
  changedEvent: string,
): TaskBroadcaster {
  const listeners = new Set<TasksListener>();
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  // Set for the duration of the store read a broadcast is actually performing, which is not the
  // same window `scheduled` covers: `scheduled` only spans the debounce delay before that read
  // starts. Without this, a change arriving while a slow read is already in flight would see
  // `scheduled` cleared and arm a second, overlapping read — exactly the N-scans-per-write cost
  // this exists to avoid, just moved from N listeners to N racing reads.
  let reading = false;
  let changedWhileReading = false;

  async function broadcast(): Promise<void> {
    scheduled = undefined;
    reading = true;
    try {
      const tasks = await store.list();
      for (const listener of listeners) listener(tasks);
    } catch (error) {
      console.error('[events] failed to read the Tasks for the event stream', error);
    } finally {
      reading = false;
      // A change that arrived mid-read was not represented in the snapshot just read — and was
      // deliberately not scheduled while `reading` held, so it must not be dropped now that the
      // read that would have missed it is done.
      if (changedWhileReading) {
        changedWhileReading = false;
        scheduleBroadcast();
      }
    }
  }

  function scheduleBroadcast(): void {
    if (reading) {
      changedWhileReading = true;
      return;
    }
    if (scheduled) return;
    scheduled = setTimeout(() => void broadcast(), PUSH_DELAY_MS);
  }

  changes.on(changedEvent, scheduleBroadcast);

  return {
    currentTasks: () => store.list(),
    subscribeTasks: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** One stream's next message, or `close` when its session no longer resolves to a scope. */
type StreamMessage =
  | { readonly _tag: 'Push'; readonly overview: DashboardOverview }
  | { readonly _tag: 'Close' };

/**
 * What one stream sends next, given the store's Tasks and the scope its session resolves to now.
 *
 * `scope` is `undefined` when the session no longer resolves (signed out, expired, revoked). That
 * stream closes rather than receiving an empty overview: an open stream must keep proving whose it
 * is, and a closed one makes the page reconnect, which the session check then refuses. A refused
 * scope closes the stream for the same reason.
 */
export function streamMessage(
  tasks: readonly StoredTask[],
  scope: TaskScopeResult | undefined,
): StreamMessage {
  if (scope === undefined || scope._tag === 'Refused') return { _tag: 'Close' };
  return { _tag: 'Push', overview: scopedOverview(scope.scope, tasks) };
}

let broadcaster: TaskBroadcaster | undefined;

/**
 * The one broadcaster this process runs, built from the real store and the real change signal.
 *
 * Lazy rather than built at module load: `createTaskBroadcaster` is what a test imports and drives
 * directly, and building this at the top level would reach for `taskStore`/`taskChanges` — Nitro
 * auto-imports resolved only inside the running server — the moment this module loaded, which is
 * exactly what a plain test import must not do.
 *
 * One `taskStore.list()` per write, shared by every listener, rather than one per listener: a
 * single signed-in user with several tabs open each held their own subscription and re-read the
 * whole store independently, so N open streams turned one write into N full scans. This is what
 * keeps that cost at one regardless of how many streams are listening.
 */
function taskBroadcaster(): TaskBroadcaster {
  broadcaster ??= createTaskBroadcaster(taskStore, taskChanges, TASK_CHANGED);
  return broadcaster;
}

export function currentTasks(): Promise<StoredTask[]> {
  return taskBroadcaster().currentTasks();
}

export function subscribeTasks(listener: TasksListener): () => void {
  return taskBroadcaster().subscribeTasks(listener);
}
