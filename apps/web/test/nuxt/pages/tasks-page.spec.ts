import type { DashboardOverview, DashboardTask } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp, useRouter } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';

import TasksPage from '~/pages/(dashboard)/tasks/index.vue';

import { pullRequestTask } from '../fixtures/inbox-tasks';

const TASK = pullRequestTask('task-1', 'acme/web', 7, 'Fix the cache');

const overviewState = vi.hoisted(() => ({
  loaded: undefined as { value: boolean } | undefined,
  tasks: undefined as { value: DashboardTask[] } | undefined,
}));
const tasksList =
  vi.fn<(input: unknown) => Promise<{ tasks: DashboardTask[]; nextCursor: null }>>();

mockNuxtImport('useDashboardOverview', () => () => ({
  overview: computed<DashboardOverview>(() => ({
    tasks: overviewState.tasks?.value ?? [],
    active: 0,
    queued: 0,
    awaitingApproval: 0,
    totalTokens: 0,
    costUsd: 0,
  })),
  loaded: computed(() => overviewState.loaded?.value ?? false),
  live: computed(() => 'live' as const),
  refresh: () => Promise.resolve(),
}));
mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' ? { tasks: { list: tasksList } } : Reflect.get(target, key, receiver),
  });
});

const mounted: { unmount: () => void }[] = [];

/** A path the signed-out test session may open: `/tasks` itself redirects to the sign-in page. */
const PATH = '/login';

async function mountPage(query: Record<string, string> = {}) {
  await useRouter().push({ path: PATH, query });
  const wrapper = await mountSuspended(TasksPage, {
    attachTo: document.body,
    route: { path: PATH, query },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe('Tasks page', () => {
  beforeEach(async () => {
    overviewState.loaded = ref(true);
    overviewState.tasks = ref<DashboardTask[]>([]);
    await useRouter().push({ path: PATH, query: {} });
    tasksList.mockReset().mockResolvedValue({ tasks: [], nextCursor: null });
    useNuxtApp()
      .vueApp.runWithContext(() => useQueryClient())
      .clear();
  });

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
  });

  it('reads the first Task of an empty deployment when the stream announces it', async () => {
    await mountPage();
    expect(tasksList).toHaveBeenCalledTimes(1);
    tasksList.mockResolvedValue({ tasks: [TASK], nextCursor: null });

    overviewState.tasks!.value = [TASK];
    await flushPromises();

    expect(tasksList).toHaveBeenCalledTimes(2);
  });

  it('does not read a second time when the overview first loads', async () => {
    overviewState.loaded!.value = false;
    await mountPage();
    expect(tasksList).toHaveBeenCalledTimes(1);

    overviewState.tasks!.value = [TASK];
    overviewState.loaded!.value = true;
    await flushPromises();

    expect(tasksList).toHaveBeenCalledTimes(1);
  });

  it('says it is loading until the first answer arrives', async () => {
    let answer: (value: { tasks: DashboardTask[]; nextCursor: null }) => void = () => {};
    tasksList.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('Loading Tasks…');
    answer({ tasks: [TASK], nextCursor: null });
    await flushPromises();
    expect(wrapper.text()).not.toContain('Loading Tasks…');
  });

  it('offers a retry when the read fails, and shows the Tasks once it works', async () => {
    tasksList.mockRejectedValueOnce(new Error('down'));

    const wrapper = await mountPage();

    expect(wrapper.get('[role="alert"]').text()).toContain('The Tasks did not load');
    tasksList.mockResolvedValue({ tasks: [TASK], nextCursor: null });
    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(tasksList).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('acme/web');
  });

  it('keeps the First page link when a later page fails', async () => {
    tasksList.mockRejectedValue(new Error('down'));

    const wrapper = await mountPage({ after: '2026-12-01T10:00:00.000Z|task-9' });

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.get('nav a').text()).toBe('First page');
  });

  it('names the repository filter when nothing matches it', async () => {
    const wrapper = await mountPage({ repository: 'web' });

    expect(wrapper.text()).toContain('No Tasks match');
    expect(wrapper.text()).toContain('Nothing matches the repository "web"');
    expect(wrapper.text()).toContain('like owner/repo');
  });
});
