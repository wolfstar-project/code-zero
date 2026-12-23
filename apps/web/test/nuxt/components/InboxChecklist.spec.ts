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
import { clearNuxtState, useNuxtApp, useRouter, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';
import { useOrganizations } from '~~/modules/organizations/composables/useOrganizations';

import InboxPage from '~/pages/(dashboard)/index.vue';

const ORGANIZATION = { id: 'org-acme', name: 'Acme', slug: 'acme' };
const INSTALL_URL = 'https://github.com/apps/code-zero/installations/new?state=signed';
const EMPTY: DashboardOverview = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
};
const WITH_A_TASK: DashboardOverview = {
  ...EMPTY,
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
/** A Task that belongs to no Organization, which only an app administrator reads. */
function withoutOrganization(status: 'completed' | 'needs-human'): DashboardOverview {
  return {
    ...EMPTY,
    tasks: WITH_A_TASK.tasks.map(({ organizationId: _, ...task }) => ({ ...task, status })),
  };
}
const ACME: InstallationView = {
  id: '42',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};
const CHOSEN: SelectedRepositoryView = {
  id: 'repo-1',
  installationId: ACME.id,
  provider: 'github',
  owner: 'acme',
  name: 'api',
  mode: 'observe',
};
const GRANTED: VisibleRepository[] = [
  { externalId: '1', owner: 'acme', name: 'api', private: false, archived: false },
];

const state = vi.hoisted(() => ({ installations: true }));
const overview = vi.fn<() => Promise<DashboardOverview>>();
const list = vi.fn<(input: unknown) => Promise<InstallationView[]>>();
const chosen = vi.fn<(input: unknown) => Promise<SelectedRepositoryView[]>>();
const repositories = vi.fn<(input: unknown) => Promise<VisibleRepository[]>>();
const start = vi.fn<(input: unknown) => Promise<{ url: string }>>();
const navigate = vi.hoisted(() =>
  vi.fn<(to: unknown, options?: unknown) => Promise<void>>(() => Promise.resolve()),
);
const organizations = vi.fn<() => Promise<{ data: unknown[] | null; error: unknown }>>();
const setActive = vi.fn<() => Promise<{ data: unknown; error: unknown }>>();
const REFUSED = { data: null, error: { message: 'secret detail' } };
const getActiveMember = vi.fn<() => Promise<{ data: { role: string } | null; error: unknown }>>();

const fakes = {
  $orpc: {
    installations: { list, repositories, start },
    organizationRepositories: { list: chosen, select: vi.fn() },
  },
  $orpcQuery: {
    dashboard: {
      overview: {
        queryOptions: () => ({ queryKey: ['inbox-checklist-spec', 'overview'], queryFn: overview }),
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
mockNuxtImport('navigateTo', () => navigate);
mockNuxtImport('useAuthClient', () => () => ({
  organization: {
    list: organizations,
    setActive,
    listMembers: () => Promise.resolve({ data: { members: [] }, error: null }),
    getActiveMember,
  },
  invite: { list: () => Promise.resolve({ data: { invites: [] }, error: null }) },
}));
mockNuxtImport(
  'useAuthCapabilities',
  () => () =>
    Promise.resolve(
      computed(() => ({ installations: state.installations, organizations: state.installations })),
    ),
);

const mounted: { unmount: () => void }[] = [];

function queryClient() {
  return useNuxtApp().vueApp.runWithContext(() => useQueryClient());
}

async function mountInbox(options: { role?: string; route?: string; organization?: boolean } = {}) {
  if (options.organization !== false) {
    useState<typeof ORGANIZATION | null>('organizations:active').value = ORGANIZATION;
    useState<{ role: string } | null>('organizations:active-member').value = {
      role: options.role ?? 'owner',
    };
  }
  const wrapper = await mountSuspended(InboxPage, {
    attachTo: document.body,
    route: options.route ?? '/',
    global: { stubs: { TaskInspector: true } },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountInbox>>;

const checklist = (wrapper: Wrapper) => wrapper.find('[data-onboarding]');
const step = (wrapper: Wrapper, key: string) => wrapper.get(`[data-step="${key}"]`);
/** Every primary action of the page, the header's included. */
const primaries = (wrapper: Wrapper) => wrapper.findAll('.btn-primary').map((item) => item.text());

describe('Inbox onboarding checklist', () => {
  beforeEach(() => {
    clearNuxtState();
    state.installations = true;
    overview.mockReset().mockResolvedValue(EMPTY);
    list.mockReset().mockResolvedValue([]);
    chosen.mockReset().mockResolvedValue([]);
    repositories.mockReset().mockResolvedValue(GRANTED);
    start.mockReset().mockResolvedValue({ url: INSTALL_URL });
    getActiveMember.mockReset().mockResolvedValue({ data: { role: 'owner' }, error: null });
    organizations.mockReset().mockResolvedValue({ data: [ORGANIZATION], error: null });
    setActive.mockReset().mockResolvedValue({ data: ORGANIZATION, error: null });
    navigate.mockClear();
    queryClient().clear();
  });

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('asks an owner to install first, and starts the Installation', async () => {
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('Nothing needs you yet');
    expect(checklist(wrapper).text()).toContain('Set up Acme in 3 steps.');
    expect(checklist(wrapper).text()).toContain('0 of 3 done');
    expect(primaries(wrapper)).toEqual(['Install the GitHub App']);
    expect(step(wrapper, 'choose').find('button').exists()).toBe(false);
    expect(step(wrapper, 'wait').find('button').exists()).toBe(false);

    await step(wrapper, 'install').get('button').trigger('click');
    await flushPromises();

    expect(start).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id });
    expect(navigate).toHaveBeenCalledWith(INSTALL_URL, { external: true });
  });

  it('frees the install button and says so when the Installation does not start', async () => {
    start.mockRejectedValue(new ORPCError('BAD_GATEWAY', { message: 'secret detail' }));
    const wrapper = await mountInbox();

    await step(wrapper, 'install').get('button').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('The Installation did not start. Try again.');
    expect(wrapper.text()).not.toContain('secret detail');
    expect(step(wrapper, 'install').get('button').attributes('disabled')).toBeUndefined();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('marks done steps with a check and no button, and opens the chooser', async () => {
    list.mockResolvedValue([ACME]);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('1 of 3 done');
    expect(step(wrapper, 'install').find('button').exists()).toBe(false);
    expect(step(wrapper, 'install').find('[data-done]').exists()).toBe(true);
    expect(step(wrapper, 'choose').text()).toContain('Mode observe');
    expect(primaries(wrapper)).toEqual(['Choose repositories']);

    await step(wrapper, 'choose').get('button').trigger('click');
    await flushPromises();

    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('acme/api');
  });

  it('says how Tasks start at step 3, and never that one will appear', async () => {
    list.mockResolvedValue([ACME]);
    chosen.mockResolvedValue([CHOSEN]);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('2 of 3 done');
    expect(primaries(wrapper)).toEqual(['New task']);
    expect(step(wrapper, 'wait').text()).toContain('Tasks start once a runner is connected.');
    expect(step(wrapper, 'wait').get('a').attributes('href')).toBe(
      'https://docs.code-zero.dev/guide/deployment',
    );
    expect(wrapper.text()).not.toMatch(/appear/iu);
  });

  it('shows a member the steps with no button and the reason', async () => {
    getActiveMember.mockResolvedValue({ data: { role: 'member' }, error: null });
    const wrapper = await mountInbox({ role: 'member' });

    expect(checklist(wrapper).findAll('button')).toHaveLength(0);
    expect(step(wrapper, 'install').text()).toContain(
      'Ask an owner or admin to install the GitHub App',
    );
  });

  it('shows a self-hosted deployment one step with the docs link, and reads nothing', async () => {
    state.installations = false;
    const wrapper = await mountInbox();

    expect(checklist(wrapper).findAll('[data-step]')).toHaveLength(1);
    expect(checklist(wrapper).text()).toContain(
      'Connect a repository through the CLI or the configuration.',
    );
    expect(checklist(wrapper).get('a').attributes('href')).toBe(
      'https://docs.code-zero.dev/guide/deployment',
    );
    expect(list).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });

  it('does not count a suspended Installation, and says why', async () => {
    list.mockResolvedValue([{ ...ACME, suspended: true }]);
    chosen.mockResolvedValue([CHOSEN]);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('0 of 3 done');
    expect(step(wrapper, 'install').text()).toContain(
      'The Installation is suspended. Resume it on GitHub.',
    );
  });

  it('is hidden once the Organization has any Task, however old', async () => {
    overview.mockResolvedValue(WITH_A_TASK);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).exists()).toBe(false);
    expect(list).not.toHaveBeenCalled();
  });

  it('shows no checklist before the Tasks answered', async () => {
    overview.mockReturnValue(Promise.withResolvers<DashboardOverview>().promise);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).exists()).toBe(false);
  });

  it('shows a loading line, not the checklist, while the Installations are read', async () => {
    list.mockReturnValue(Promise.withResolvers<InstallationView[]>().promise);
    const wrapper = await mountInbox();

    expect(checklist(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('Loading the setup steps…');
  });

  it('says that the setup steps did not load, and reads again on Retry', async () => {
    list.mockRejectedValueOnce(new ORPCError('INTERNAL_SERVER_ERROR'));
    const wrapper = await mountInbox();

    expect(checklist(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('The setup steps did not load. Try again.');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(checklist(wrapper).text()).toContain('0 of 3 done');
  });

  it('reads the Tasks again when a session gets its first Organization', async () => {
    let active = false;
    overview.mockImplementation(() => Promise.resolve(active ? WITH_A_TASK : EMPTY));
    const wrapper = await mountInbox({ organization: false });

    active = true;
    await useNuxtApp().vueApp.runWithContext(() => useOrganizations().refresh());
    await flushPromises();

    expect(checklist(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('task-old');
  });

  it('shows no empty state while the Organizations are still read', async () => {
    organizations.mockReturnValue(Promise.withResolvers<{ data: []; error: null }>().promise);
    const wrapper = await mountInbox({ organization: false });
    void useNuxtApp().vueApp.runWithContext(() => useOrganizations().refresh());
    await flushPromises();

    expect(wrapper.text()).not.toContain('No tasks recorded');
    expect(wrapper.text()).toContain('Loading the setup steps…');
  });

  it('keeps the empty state for an account with no Organization', async () => {
    organizations.mockResolvedValue({ data: [], error: null });
    const wrapper = await mountInbox({ organization: false });
    await useNuxtApp().vueApp.runWithContext(() => useOrganizations().refresh());
    await flushPromises();

    expect(wrapper.text()).toContain('No tasks recorded');
    expect(checklist(wrapper).exists()).toBe(false);
  });

  it.each([
    ['list', organizations],
    ['set-active', setActive],
  ])('says that the Organizations did not load after a failed %s, and retries', async (_, call) => {
    call.mockResolvedValueOnce(REFUSED);
    const wrapper = await mountInbox({ organization: false });
    await useNuxtApp().vueApp.runWithContext(() => useOrganizations().refresh());
    await flushPromises();

    expect(wrapper.text()).toContain('The Organizations did not load. Try again.');
    expect(wrapper.text()).not.toContain('No tasks recorded');
    expect(wrapper.text()).not.toContain('secret detail');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(checklist(wrapper).text()).toContain('0 of 3 done');
  });

  it('says so beside a Task with no Organization too', async () => {
    overview.mockResolvedValue(withoutOrganization('completed'));
    organizations.mockResolvedValueOnce(REFUSED);
    const wrapper = await mountInbox({ organization: false });
    await useNuxtApp().vueApp.runWithContext(() => useOrganizations().refresh());
    await flushPromises();

    expect(wrapper.text()).toContain('task-old');
    expect(wrapper.text()).toContain('The Organizations did not load. Try again.');
  });

  it('shows the setup error and Retry beside a Task with no Organization', async () => {
    overview.mockResolvedValue(withoutOrganization('completed'));
    list.mockRejectedValueOnce(new ORPCError('INTERNAL_SERVER_ERROR'));
    const wrapper = await mountInbox();

    expect(wrapper.text()).toContain('task-old');
    expect(wrapper.text()).toContain('The setup steps did not load. Try again.');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(checklist(wrapper).text()).toContain('0 of 3 done');
  });

  it('shows no empty state while the Tasks are still read', async () => {
    overview.mockReturnValue(Promise.withResolvers<DashboardOverview>().promise);
    const wrapper = await mountInbox();

    expect(wrapper.text()).not.toContain('No tasks recorded');
    expect(wrapper.text()).toContain('Loading Tasks…');
  });

  it('shows the checklist beside a Task that belongs to no Organization', async () => {
    overview.mockResolvedValue(withoutOrganization('completed'));
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('Nothing needs you yet');
    expect(wrapper.text()).toContain('task-old');
  });

  it('does not say that nothing needs you while such a Task waits', async () => {
    overview.mockResolvedValue(withoutOrganization('needs-human'));
    const wrapper = await mountInbox();

    expect(checklist(wrapper).text()).toContain('Set up Acme in 3 steps.');
    expect(wrapper.text()).not.toContain('Nothing needs you yet');
    expect(wrapper.find('[aria-label="Review task-old"]').exists()).toBe(true);
  });

  it('opens the chooser for the Installation the callback names, even with Tasks', async () => {
    overview.mockResolvedValue(WITH_A_TASK);
    list.mockResolvedValue([ACME]);
    await mountInbox({ route: '/?installation=42' });

    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('acme/api');
    expect(repositories).toHaveBeenCalledWith({
      organizationId: ORGANIZATION.id,
      installationId: '42',
    });
  });

  it('ignores an Installation in the address that is not the Organization’s', async () => {
    list.mockResolvedValue([ACME]);
    await mountInbox({ route: '/?installation=7' });

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(repositories).not.toHaveBeenCalled();
    await useRouter().replace('/');
  });
});
