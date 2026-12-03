import type { StoredTask, TaskStore } from '@code-zero/api';
import { describe, expect, it } from 'vitest';

import { observeWrites } from '../../server/utils/store.js';

const TASK: StoredTask = {
  id: 'cz_alpha_0001',
  repository: 'acme/checkout',
  status: 'queued',
  createdAt: '2026-08-09T09:00:00.000Z',
  updatedAt: '2026-08-09T09:00:00.000Z',
  events: [],
};

/** An in-memory stand-in, so this covers the wrapper rather than the deployment's KV driver. */
function memoryStore(): TaskStore & { readonly saved: StoredTask[] } {
  const saved: StoredTask[] = [];
  return {
    saved,
    get: (id) => Promise.resolve(saved.find((task) => task.id === id)),
    list: () => Promise.resolve([...saved]),
    save: async (task) => void saved.push(task),
    claimApproval: () => Promise.resolve({ _tag: 'Unavailable' }),
    settleApproval: () => Promise.resolve(),
    releaseApproval: () => Promise.resolve(),
  };
}

/** A store that only reads and writes; these cases never claim an Approval. */
function writeOnly(save: TaskStore['save']): TaskStore {
  return { ...memoryStore(), save };
}

describe('observeWrites', () => {
  it('announces every write, which is what a connected board is waiting on', async () => {
    let notified = 0;
    const store = observeWrites(memoryStore(), () => {
      notified += 1;
    });

    await store.save(TASK);
    await store.save({ ...TASK, status: 'running' });

    expect(notified).toBe(2);
  });

  it('announces only after the write landed, so a listener cannot read the old state', async () => {
    const order: string[] = [];
    const store = observeWrites(
      writeOnly(async () => {
        await Promise.resolve();
        order.push('saved');
      }),
      () => order.push('notified'),
    );

    await store.save(TASK);

    expect(order).toEqual(['saved', 'notified']);
  });

  it('says nothing when the write failed, because nothing changed to look at', async () => {
    let notified = 0;
    const store = observeWrites(
      writeOnly(() => Promise.reject(new Error('storage unavailable'))),
      () => {
        notified += 1;
      },
    );

    await expect(store.save(TASK)).rejects.toThrow('storage unavailable');
    expect(notified).toBe(0);
  });

  it('reads straight through, so a subscriber re-reading sees what was written', async () => {
    const store = observeWrites(memoryStore(), () => undefined);

    await store.save(TASK);

    await expect(store.get(TASK.id)).resolves.toEqual(TASK);
    await expect(store.list()).resolves.toEqual([TASK]);
  });

  it('claims, settles and releases an Approval on the inner store, announcing nothing', async () => {
    const calls: unknown[][] = [];
    let notified = 0;
    const at = new Date('2026-12-03T10:00:00.000Z');
    const store = observeWrites(
      {
        ...memoryStore(),
        claimApproval: async (...args) => {
          calls.push(['claim', ...args]);
          return { _tag: 'Claimed', token: 't' };
        },
        settleApproval: async (...args) => void calls.push(['settle', ...args]),
        releaseApproval: async (...args) => void calls.push(['release', ...args]),
      },
      () => {
        notified += 1;
      },
    );

    await expect(store.claimApproval(TASK.id, at)).resolves.toEqual({
      _tag: 'Claimed',
      token: 't',
    });
    await store.settleApproval(TASK.id, 't', at);
    await store.releaseApproval(TASK.id, 't');

    expect(calls).toEqual([
      ['claim', TASK.id, at],
      ['settle', TASK.id, 't', at],
      ['release', TASK.id, 't'],
    ]);
    expect(notified).toBe(0);
  });
});
