import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import { useOrganizations } from '../../../modules/organizations/composables/useOrganizations.js';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const NORTHWIND = { id: 'org_b', name: 'Northwind', slug: 'northwind' };

const list = vi.fn<() => Promise<{ data: unknown[] | null; error?: unknown }>>();
const setActive =
  vi.fn<(input: { organizationId: string }) => Promise<{ data: unknown; error?: unknown }>>();
const REFUSED = { data: null, error: { message: 'secret detail' } };
const listMembers = vi.fn<() => Promise<{ data: { members: unknown[] } }>>();
const getActiveMember = vi.fn<() => Promise<{ data: { role: string } }>>();
const update = vi.fn<() => Promise<{ data: unknown; error: null }>>();

const session = vi.hoisted(() => ({ activeOrganizationId: null as string | null }));

mockNuxtImport('useUserSession', () => () => ({
  session: ref({ activeOrganizationId: session.activeOrganizationId }),
}));

mockNuxtImport('useAuthClient', () => () => ({
  organization: { list, setActive, listMembers, getActiveMember, update },
}));

const OVERVIEW_KEY = ['dashboard', 'overview'];
const OVERVIEW = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 2,
  totalTokens: 0,
  costUsd: 0,
};

const Host = defineComponent({
  setup() {
    const organizations = useOrganizations();
    const queryClient = useQueryClient();
    return { organizations, queryClient };
  },
  render: () => h('div'),
});

async function mountHost() {
  const wrapper = await mountSuspended(Host);
  const { organizations, queryClient } = wrapper.vm;
  queryClient.setQueryData(OVERVIEW_KEY, OVERVIEW);
  return { organizations, queryClient };
}

describe('useOrganizations', () => {
  beforeEach(() => {
    clearNuxtState();
    session.activeOrganizationId = null;
    list.mockReset().mockResolvedValue({ data: [ACME, NORTHWIND] });
    setActive
      .mockReset()
      .mockImplementation(({ organizationId }) =>
        Promise.resolve({ data: organizationId === ACME.id ? ACME : NORTHWIND }),
      );
    listMembers.mockReset().mockResolvedValue({ data: { members: [] } });
    getActiveMember.mockReset().mockResolvedValue({ data: { role: 'owner' } });
  });

  it('drops the overview read in no Organization when the first one becomes active', async () => {
    const { organizations, queryClient } = await mountHost();

    await organizations.refresh();

    expect(setActive).toHaveBeenCalledWith({ organizationId: ACME.id });
    expect(organizations.activeOrganization.value?.id).toBe(ACME.id);
    expect(queryClient.getQueryData(OVERVIEW_KEY)).toBeUndefined();
  });

  it("keeps the session's active Organization after a reload instead of picking the first", async () => {
    session.activeOrganizationId = NORTHWIND.id;
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(setActive).not.toHaveBeenCalled();
    expect(organizations.activeOrganization.value?.id).toBe(NORTHWIND.id);
    expect(listMembers).toHaveBeenCalled();
    expect(getActiveMember).toHaveBeenCalled();
  });

  it('falls back to the first Organization when the session names one that is gone', async () => {
    session.activeOrganizationId = 'org_removed';
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(setActive).toHaveBeenCalledWith({ organizationId: ACME.id });
  });

  it('drops every cached read at once when the Member switches Organization', async () => {
    const { organizations, queryClient } = await mountHost();
    await organizations.refresh();

    await organizations.setActive(NORTHWIND.id);

    expect(organizations.activeOrganization.value?.id).toBe(NORTHWIND.id);
    expect(queryClient.getQueryData(OVERVIEW_KEY)).toBeUndefined();
  });

  it('reads the role without waiting for the cached reads to answer again', async () => {
    const slow = Promise.withResolvers<string>();
    const read = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockReturnValue(slow.promise);
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          useQuery({ queryKey: ['slow'], queryFn: read });
          return { organizations: useOrganizations() };
        },
        render: () => h('div'),
      }),
    );
    await flushPromises();

    const refreshing = wrapper.vm.organizations.refresh();
    await flushPromises();

    expect(read).toHaveBeenCalledTimes(2);
    expect(wrapper.vm.organizations.activeMember.value?.role).toBe('owner');
    slow.resolve('second');
    await refreshing;
    wrapper.unmount();
  });

  it('reads the role of the Member in the active Organization', async () => {
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(organizations.activeMember.value?.role).toBe('owner');
  });

  it('reads the list once when the sidebar and a page ask together', async () => {
    const { organizations } = await mountHost();

    await Promise.all([organizations.refresh(), organizations.refresh()]);

    expect(list).toHaveBeenCalledTimes(1);
    expect(setActive).toHaveBeenCalledTimes(1);
  });

  it('drops the Members of the previous Organization before the new ones arrive', async () => {
    listMembers.mockResolvedValueOnce({ data: { members: [{ id: 'm1' }] } });
    const { organizations } = await mountHost();
    await organizations.refresh();
    expect(organizations.members.value).toHaveLength(1);

    listMembers.mockReturnValue(new Promise(() => {}));
    getActiveMember.mockReturnValue(new Promise(() => {}));
    void organizations.setActive(NORTHWIND.id);
    await flushPromises();

    expect(organizations.members.value).toEqual([]);
    expect(organizations.activeMember.value).toBeNull();
  });

  it('stays on the Organization switched to while a save of the previous one answers', async () => {
    const save = Promise.withResolvers<{ data: unknown; error: null }>();
    update.mockReturnValue(save.promise);
    const { organizations } = await mountHost();
    await organizations.refresh();

    const saving = organizations.update({ name: 'Acme Labs', slug: 'acme' });
    await organizations.setActive(NORTHWIND.id);
    save.resolve({ data: ACME, error: null });
    await saving;

    expect(organizations.activeOrganization.value?.id).toBe(NORTHWIND.id);
  });

  it('says that the read failed when the list fails', async () => {
    list.mockResolvedValue(REFUSED);
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(organizations.organizationsRead.value).toBe('failed');
    expect(organizations.activeOrganization.value).toBeNull();
  });

  it('says that the read failed when the first activation fails', async () => {
    setActive.mockResolvedValue(REFUSED);
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(organizations.organizationsRead.value).toBe('failed');
    expect(organizations.activeOrganization.value).toBeNull();
  });

  it.each([
    ['list', list],
    ['set-active', setActive],
  ])('reads again after a failed %s', async (_, call) => {
    call.mockResolvedValueOnce(REFUSED);
    const { organizations } = await mountHost();
    await organizations.refresh();

    await organizations.refresh();

    expect(organizations.organizationsRead.value).toBe('loaded');
    expect(organizations.activeOrganization.value?.id).toBe(ACME.id);
    expect(organizations.error.value).toBeNull();
  });

  it('keeps the current Organization when a later switch fails', async () => {
    const { organizations } = await mountHost();
    await organizations.refresh();
    setActive.mockResolvedValue(REFUSED);

    await organizations.setActive(NORTHWIND.id);

    expect(organizations.activeOrganization.value?.id).toBe(ACME.id);
    expect(organizations.organizationsRead.value).toBe('loaded');
    expect(organizations.error.value).toBe('organizations.errors.generic');
  });

  it('keeps the current Organization when a later list read fails', async () => {
    const { organizations } = await mountHost();
    await organizations.refresh();
    list.mockResolvedValue(REFUSED);

    await organizations.refresh();

    expect(organizations.activeOrganization.value?.id).toBe(ACME.id);
    expect(organizations.organizationsRead.value).toBe('loaded');
  });

  it('drops a role that answers after a switch', async () => {
    const late = Promise.withResolvers<{ data: { role: string } }>();
    const { organizations } = await mountHost();
    await organizations.refresh();
    getActiveMember
      .mockReturnValueOnce(late.promise)
      .mockResolvedValue({ data: { role: 'member' } });

    const reading = organizations.refreshActiveMember();
    await organizations.setActive(NORTHWIND.id);
    late.resolve({ data: { role: 'owner' } });
    await reading;

    expect(organizations.activeMember.value?.role).toBe('member');
  });
});
