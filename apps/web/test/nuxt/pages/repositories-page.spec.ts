import type {
  DashboardOverview,
  InstallationView,
  SelectedRepositoryView,
  VisibleRepository,
} from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';

import RepositoriesPage from '~/pages/(dashboard)/repositories.vue';

const ORGANIZATION = { id: 'org-acme', name: 'Acme', slug: 'acme' };
const INSTALLATION: InstallationView = {
  id: 'inst-1',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};
const CHOSEN: SelectedRepositoryView[] = [
  {
    id: 'repo-1',
    installationId: INSTALLATION.id,
    provider: 'github',
    owner: 'acme',
    name: 'api',
    mode: 'observe',
  },
  {
    id: 'repo-2',
    installationId: INSTALLATION.id,
    provider: 'github',
    owner: 'acme',
    name: 'web',
    mode: 'suggest',
  },
];
const OVERVIEW: DashboardOverview = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
};

const state = vi.hoisted(() => ({
  installations: true,
  organizations: true,
  overview: undefined as unknown,
}));
const WITH_A_TASK: DashboardOverview = {
  ...OVERVIEW,
  tasks: [
    {
      id: 'task-old',
      organizationId: 'org-acme',
      repository: 'acme/api',
      status: 'completed',
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
      events: [],
    },
  ],
};
const installationsList = vi.fn<(input: unknown) => Promise<InstallationView[]>>();
const installationsRepositories = vi.fn<(input: unknown) => Promise<VisibleRepository[]>>();
const chosenList = vi.fn<(input: unknown) => Promise<SelectedRepositoryView[]>>();
const setMode = vi.fn<(input: unknown) => Promise<SelectedRepositoryView>>();
const remove = vi.fn<(input: unknown) => Promise<{ removed: boolean }>>();

const fakes = {
  $orpc: {
    installations: { list: installationsList, repositories: installationsRepositories },
    organizationRepositories: { list: chosenList, setMode, remove, select: vi.fn() },
  },
  $orpcQuery: {
    dashboard: {
      overview: {
        queryOptions: () => ({
          queryKey: ['repositories-page-spec', 'overview'],
          queryFn: () => Promise.resolve(state.overview ?? OVERVIEW),
        }),
      },
    },
  },
};

mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' || key === '$orpcQuery' ? fakes[key] : Reflect.get(target, key, receiver),
  });
});
mockNuxtImport(
  'useAuthCapabilities',
  () => () =>
    Promise.resolve(
      computed(() => ({
        installations: state.installations,
        organizations: state.organizations,
      })),
    ),
);

const mounted: { unmount: () => void }[] = [];

async function mountPage(role: string | null = 'owner') {
  useState<typeof ORGANIZATION | null>('organizations:active').value = ORGANIZATION;
  useState<{ role: string } | null>('organizations:active-member').value =
    role === null ? null : { role };
  const wrapper = await mountSuspended(RepositoriesPage, { attachTo: document.body });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe('Repositories page', () => {
  beforeEach(() => {
    state.installations = true;
    state.organizations = true;
    state.overview = undefined;
    installationsList.mockReset().mockResolvedValue([INSTALLATION]);
    installationsRepositories.mockReset().mockResolvedValue([]);
    chosenList.mockReset().mockResolvedValue(CHOSEN);
    setMode.mockReset().mockResolvedValue({ ...CHOSEN[0]!, mode: 'suggest' });
    remove.mockReset().mockResolvedValue({ removed: true });
    useNuxtApp()
      .vueApp.runWithContext(() => useQueryClient())
      .clear();
  });

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
  });

  it('shows the CLI path and reads no repository without the installation service', async () => {
    state.installations = false;

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('Connect a repository through the CLI or the configuration.');
    expect(chosenList).not.toHaveBeenCalled();
    expect(installationsList).not.toHaveBeenCalled();
  });

  it('shows one row per chosen repository for an owner', async () => {
    const wrapper = await mountPage('owner');

    expect(chosenList).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id });
    expect(wrapper.text()).toContain('acme/api');
    expect(wrapper.text()).toContain('acme/web');
    const choose = wrapper.findAll('button').find((b) => b.text() === 'Choose repositories');
    expect(choose?.attributes('disabled')).toBeUndefined();
  });

  it('says it is loading until the chosen repositories arrive', async () => {
    let answer: (value: SelectedRepositoryView[]) => void = () => {};
    chosenList.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('Loading repositories…');
    expect(wrapper.text()).not.toContain('No repository chosen yet');
    answer(CHOSEN);
    await flushPromises();
    expect(wrapper.text()).not.toContain('Loading repositories…');
    expect(wrapper.text()).toContain('acme/api');
  });

  it('offers a retry that reads again when a list fails to load', async () => {
    chosenList.mockRejectedValueOnce(new Error('down'));
    installationsList.mockRejectedValueOnce(new Error('down'));

    const wrapper = await mountPage();

    expect(wrapper.get('[role="alert"]').text()).toContain('The repositories did not load');
    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(chosenList).toHaveBeenCalledTimes(2);
    expect(installationsList).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-retry]').exists()).toBe(false);
    expect(wrapper.text()).toContain('acme/api');
  });

  it('disables every control for a Member and says why, without reading the Installation', async () => {
    const wrapper = await mountPage('member');

    expect(wrapper.text()).toContain('acme/api');
    const reason = wrapper.get('#repositories-manager-only');
    expect(reason.text()).toBe(
      'Only an owner or admin can change a Mode, remove a repository or choose repositories.',
    );
    const choose = wrapper.findAll('button').find((b) => b.text() === 'Choose repositories');
    expect(choose?.attributes('disabled')).toBeDefined();
    expect(choose?.attributes('aria-describedby')).toBe('repositories-manager-only');
    const removes = wrapper.findAll('button[aria-label^="Remove "]');
    expect(removes.length).toBeGreaterThan(0);
    for (const button of removes) {
      expect(button.attributes('disabled')).toBeDefined();
      expect(button.attributes('aria-describedby')).toBe('repositories-manager-only');
    }
    for (const select of wrapper.findAll('button[role="combobox"]')) {
      expect(select.attributes('disabled')).toBeDefined();
    }
    expect(installationsRepositories).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('points a Member with no chosen repository at the checklist', async () => {
    chosenList.mockResolvedValue([]);

    const wrapper = await mountPage('member');

    expect(wrapper.text()).toContain('No repository chosen yet');
    expect(wrapper.get('a[href="/"]').text()).toBe('Open the checklist');
  });

  it('opens the chooser from the empty state once a Task exists', async () => {
    state.overview = WITH_A_TASK;
    chosenList.mockResolvedValue([]);
    const wrapper = await mountPage('owner');

    expect(wrapper.find('a[href="/"]').exists()).toBe(false);
    await wrapper.get('[data-empty-choose]').trigger('click');
    await flushPromises();

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it.each([
    ['a Member', 'member', [INSTALLATION]],
    ['a suspended Installation', 'owner', [{ ...INSTALLATION, suspended: true }]],
  ])('links to the Installations once a Task exists, for %s', async (_, role, installations) => {
    state.overview = WITH_A_TASK;
    chosenList.mockResolvedValue([]);
    installationsList.mockResolvedValue(installations);
    const wrapper = await mountPage(role);

    expect(wrapper.find('a[href="/"]').exists()).toBe(false);
    expect(wrapper.get('a[href="/organization/installations"]').text()).toBe('Open Installations');
  });

  it('saves a Mode change through organizationRepositories.setMode', async () => {
    const wrapper = await mountPage('owner');
    const table = wrapper.findComponent({ name: 'RepositoriesTable' });

    table.vm.$emit('mode', { id: 'repo-1', name: 'acme/api', mode: 'observe' }, 'suggest');
    await flushPromises();

    expect(setMode).toHaveBeenCalledWith({
      organizationId: ORGANIZATION.id,
      id: 'repo-1',
      mode: 'suggest',
    });
    // The list is read again, so the row shows what the server holds.
    expect(chosenList).toHaveBeenCalledTimes(2);
  });

  it('keeps the Mode asked for on every row while their calls are in flight', async () => {
    const release: (() => void)[] = [];
    setMode.mockImplementation(
      () =>
        new Promise((resolve) => {
          release.push(() => resolve(CHOSEN[0]!));
        }),
    );
    const wrapper = await mountPage('owner');
    const table = wrapper.findComponent({ name: 'RepositoriesTable' });

    table.vm.$emit('mode', { id: 'repo-1', name: 'acme/api', mode: 'observe' }, 'suggest');
    table.vm.$emit('mode', { id: 'repo-2', name: 'acme/web', mode: 'suggest' }, 'observe');
    await flushPromises();

    expect(table.props('pending')).toEqual({ 'repo-1': 'suggest', 'repo-2': 'observe' });
    for (const done of release) done();
    await flushPromises();
    expect(table.props('pending')).toEqual({});
  });

  it('asks before it removes a repository, and removes it on confirm', async () => {
    const wrapper = await mountPage('owner');

    await wrapper.findAll('button[aria-label="Remove acme/api"]')[0]?.trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Remove acme/api?');
    expect(remove).not.toHaveBeenCalled();

    document.body.querySelector<HTMLButtonElement>('[data-confirm-remove]')?.click();
    await flushPromises();

    expect(remove).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id, id: 'repo-1' });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('says GitHub could not be reached when a Mode change fails with BAD_GATEWAY', async () => {
    setMode.mockRejectedValue(new ORPCError('BAD_GATEWAY'));
    const wrapper = await mountPage('owner');

    wrapper
      .findComponent({ name: 'RepositoriesTable' })
      .vm.$emit('mode', { id: 'repo-1', name: 'acme/api', mode: 'observe' }, 'suggest');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('GitHub could not be reached.');
  });
});
