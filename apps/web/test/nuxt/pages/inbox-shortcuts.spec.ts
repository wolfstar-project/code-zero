import type { DashboardOverview } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { useAppShortcuts } from '~~/modules/shared/composables/useAppShortcuts';

import InboxPage from '~/pages/(dashboard)/index.vue';

const OVERVIEW: DashboardOverview = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
};

const overview = vi.fn<() => Promise<DashboardOverview>>(() => Promise.resolve(OVERVIEW));
const fakes = {
  $orpcQuery: {
    dashboard: {
      overview: {
        queryOptions: () => ({ queryKey: ['inbox-shortcuts-spec', 'overview'], queryFn: overview }),
      },
    },
  },
};

mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpcQuery' ? fakes.$orpcQuery : Reflect.get(target, key, receiver),
  });
});

/** The Inbox inside the shell's key bindings, as the default layout pairs them. */
const Shell = defineComponent({
  setup() {
    useAppShortcuts();
    return () => h(InboxPage);
  },
});

async function press(key: string): Promise<void> {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await flushPromises();
}

describe('Inbox shortcuts', () => {
  it('refreshes on r, and not on the r that ends g then r', async () => {
    const wrapper = await mountSuspended(Shell);
    await flushPromises();
    const opened = overview.mock.calls.length;

    await press('g');
    await press('r');
    expect(overview).toHaveBeenCalledTimes(opened);

    await press('r');
    expect(overview).toHaveBeenCalledTimes(opened + 1);
    wrapper.unmount();
  });
});
