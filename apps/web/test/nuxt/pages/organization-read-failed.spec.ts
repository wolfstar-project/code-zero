import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';

import GeneralPage from '~/pages/(dashboard)/organization/general.vue';
import InstallationsPage from '~/pages/(dashboard)/organization/installations.vue';
import MembersPage from '~/pages/(dashboard)/organization/members.vue';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };

type Answer = Promise<{ data: unknown; error: unknown }>;
const ok = (data: unknown): Answer => Promise.resolve({ data, error: null });
const refused = (): Answer => Promise.resolve({ data: null, error: { message: 'secret detail' } });
const list = vi.fn<() => Answer>();
const setActive = vi.fn<() => Answer>();

mockNuxtImport('useAuthClient', () => () => ({
  organization: {
    list,
    setActive,
    listMembers: () => ok({ members: [] }),
    getActiveMember: () => ok({ id: 'm1', role: 'owner' }),
  },
  invite: { list: () => ok({ invites: [] }) },
}));
mockNuxtImport(
  'useAuthCapabilities',
  () => () =>
    Promise.resolve(
      computed(() => ({
        organizations: true,
        installations: true,
        organizationInvitations: true,
      })),
    ),
);

const mounted: { unmount: () => void }[] = [];

async function mount(page: typeof MembersPage) {
  const wrapper = await mountSuspended(page, {
    global: { stubs: { OrganizationsInstallations: true } },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe.each([
  ['General', GeneralPage],
  ['Members', MembersPage],
  ['Installations', InstallationsPage],
])('%s page when the Organizations are not read', (_, page) => {
  beforeEach(() => {
    clearNuxtState();
    list.mockReset().mockImplementation(() => ok([ACME]));
    setActive.mockReset().mockImplementation(() => ok(ACME));
  });

  afterEach(() => {
    while (mounted.length > 0) mounted.pop()?.unmount();
  });

  it.each([
    ['list', list],
    ['set-active', setActive],
  ])('says so once after a failed %s, and reads again on Retry', async (__, call) => {
    call.mockImplementationOnce(refused);
    const wrapper = await mount(page);

    const alerts = wrapper.findAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.text()).toContain('The Organizations did not load. Try again.');
    expect(wrapper.text()).not.toContain('Select an organization first.');
    expect(wrapper.text()).not.toContain('secret detail');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-retry]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Select an organization first.');
  });

  it('says to select an Organization only when the account has none', async () => {
    list.mockImplementation(() => ok([]));
    const wrapper = await mount(page);

    expect(wrapper.text()).toContain('Select an organization first.');
    expect(wrapper.find('[data-retry]').exists()).toBe(false);
  });
});
