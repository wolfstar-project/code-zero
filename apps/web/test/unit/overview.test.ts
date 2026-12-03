import { EventEmitter } from 'node:events';

import type { StoredTask, TaskScope, TaskScopeResult } from '@code-zero/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTaskBroadcaster, streamMessage } from '../../server/utils/overview.js';

const CHANGED = 'changed';

/** A stored Task owned by `organizationId`. */
function taskOf(organizationId: string): StoredTask {
  return {
    id: `cz_${organizationId}`,
    repository: 'wolfstar-project/code-zero',
    status: 'running',
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    events: [],
    organizationId,
  };
}

/** A session Member's scope in `organizationId`. */
function member(organizationId: string): TaskScope {
  return {
    _tag: 'Member',
    userId: 'usr_1',
    organizationId,
    membership: { role: 'member', managesPolicy: false, approvesTasks: false },
    administrator: false,
  };
}

function scoped(scope: TaskScope): TaskScopeResult {
  return { _tag: 'Scoped', scope };
}

/** A `store.list()` a test can resolve or reject on its own schedule. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createTaskBroadcaster', () => {
  it('coalesces a burst of changes into one store read', async () => {
    let reads = 0;
    const store = { list: () => Promise.resolve<StoredTask[]>(((reads += 1), [])) };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    const received: unknown[] = [];
    broadcaster.subscribeTasks((overview) => received.push(overview));

    changes.emit(CHANGED);
    changes.emit(CHANGED);
    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);

    expect(reads).toBe(1);
    expect(received).toHaveLength(1);
  });

  it('shares one read across every subscribed listener', async () => {
    let reads = 0;
    const store = { list: () => Promise.resolve<StoredTask[]>(((reads += 1), [])) };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    let a = 0;
    let b = 0;
    broadcaster.subscribeTasks(() => {
      a += 1;
    });
    broadcaster.subscribeTasks(() => {
      b += 1;
    });

    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);

    expect(reads).toBe(1);
    expect(a).toBe(1);
    expect(b).toBe(1);
  });

  it('does not start a second read while one is already in flight', async () => {
    const first = deferred<StoredTask[]>();
    const reads: number[] = [];
    const store = {
      list: () => {
        reads.push(reads.length);
        return first.promise;
      },
    };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    broadcaster.subscribeTasks(() => undefined);

    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);
    expect(reads).toHaveLength(1);

    // A second change arrives while the first read is still unresolved. Without the `reading`
    // guard, this would arm a second timer and start a second, overlapping read once it fires.
    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);
    expect(reads).toHaveLength(1);

    first.resolve([]);
  });

  it('does not drop a change that arrived while a read was in flight', async () => {
    const first = deferred<StoredTask[]>();
    const second = deferred<StoredTask[]>();
    const responses = [first.promise, second.promise];
    let reads = 0;
    const store = {
      list: () => {
        const response = responses[reads];
        reads += 1;
        return response ?? Promise.resolve([]);
      },
    };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    let received = 0;
    broadcaster.subscribeTasks(() => {
      received += 1;
    });

    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);
    expect(reads).toBe(1);

    // Arrives mid-read: not scheduled immediately, but not lost either.
    changes.emit(CHANGED);

    first.resolve([]);
    // Let the first read's `.finally` run and, seeing the change above, schedule the next one.
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(250);

    expect(reads).toBe(2);
    second.resolve([]);
    await vi.advanceTimersByTimeAsync(0);

    expect(received).toBe(2);
  });

  it('reports a failed read without throwing, and keeps taking later changes', async () => {
    const errors: unknown[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    let reads = 0;
    const store = {
      list: () => {
        reads += 1;
        return reads === 1 ? Promise.reject(new Error('storage unavailable')) : Promise.resolve([]);
      },
    };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    let received = 0;
    broadcaster.subscribeTasks(() => {
      received += 1;
    });

    try {
      changes.emit(CHANGED);
      await vi.advanceTimersByTimeAsync(250);
      expect(errors).toHaveLength(1);
      expect(received).toBe(0);

      changes.emit(CHANGED);
      await vi.advanceTimersByTimeAsync(250);
      expect(received).toBe(1);
    } finally {
      console.error = originalError;
    }
  });

  it('answers currentTasks immediately, without waiting for the debounce window', async () => {
    const store = { list: () => Promise.resolve<StoredTask[]>([taskOf('org_a')]) };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);

    await expect(broadcaster.currentTasks()).resolves.toMatchObject([{ organizationId: 'org_a' }]);
  });

  it('stops delivering to a stream once it unsubscribes', async () => {
    const store = { list: () => Promise.resolve<StoredTask[]>([]) };
    const changes = new EventEmitter();
    const broadcaster = createTaskBroadcaster(store, changes, CHANGED);
    let received = 0;
    const unsubscribe = broadcaster.subscribeTasks(() => {
      received += 1;
    });

    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);
    expect(received).toBe(1);

    unsubscribe();
    changes.emit(CHANGED);
    await vi.advanceTimersByTimeAsync(250);
    expect(received).toBe(1);
  });
});

describe('streamMessage', () => {
  it('pushes only the scope’s Tasks', () => {
    const message = streamMessage([taskOf('org_a'), taskOf('org_b')], scoped(member('org_a')));
    expect(message).toMatchObject({
      _tag: 'Push',
      overview: { tasks: [{ organizationId: 'org_a' }] },
    });
    expect(message._tag === 'Push' ? message.overview.tasks : []).toHaveLength(1);
  });

  it('closes the stream when the session is gone', () => {
    expect(streamMessage([taskOf('org_a')], undefined)).toEqual({ _tag: 'Close' });
  });

  it('closes the stream when the caller is refused a Task read', () => {
    expect(
      streamMessage([taskOf('org_a')], { _tag: 'Refused', reason: 'An organization API key' }),
    ).toEqual({ _tag: 'Close' });
  });
});
