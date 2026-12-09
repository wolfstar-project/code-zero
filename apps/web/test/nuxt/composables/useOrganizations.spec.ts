import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { useQueryClient } from '@tanstack/vue-query';
import { clearNuxtState } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import { useOrganizations } from '../../../modules/organizations/composables/useOrganizations.js';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const NORTHWIND = { id: 'org_b', name: 'Northwind', slug: 'northwind' };

const list = vi.fn<() => Promise<{ data: unknown[] }>>();
const setActive = vi.fn<(input: { organizationId: string }) => Promise<{ data: unknown }>>();
const listMembers = vi.fn<() => Promise<{ data: { members: unknown[] } }>>();
const getActiveMember = vi.fn<() => Promise<{ data: { role: string } }>>();

mockNuxtImport('useAuthClient', () => () => ({
  organization: { list, setActive, listMembers, getActiveMember },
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
    list.mockReset().mockResolvedValue({ data: [ACME, NORTHWIND] });
    setActive
      .mockReset()
      .mockImplementation(({ organizationId }) =>
        Promise.resolve({ data: organizationId === ACME.id ? ACME : NORTHWIND }),
      );
    listMembers.mockReset().mockResolvedValue({ data: { members: [] } });
    getActiveMember.mockReset().mockResolvedValue({ data: { role: 'owner' } });
  });

  it('keeps the overview it already loaded when the first Organization becomes active', async () => {
    const { organizations, queryClient } = await mountHost();

    await organizations.refresh();

    expect(setActive).toHaveBeenCalledWith({ organizationId: ACME.id });
    expect(organizations.activeOrganization.value?.id).toBe(ACME.id);
    expect(queryClient.getQueryData(OVERVIEW_KEY)).toEqual(OVERVIEW);
  });

  it('drops every cached read at once when the Member switches Organization', async () => {
    const { organizations, queryClient } = await mountHost();
    await organizations.refresh();

    await organizations.setActive(NORTHWIND.id);

    expect(organizations.activeOrganization.value?.id).toBe(NORTHWIND.id);
    expect(queryClient.getQueryData(OVERVIEW_KEY)).toBeUndefined();
  });

  it('reads the role of the Member in the active Organization', async () => {
    const { organizations } = await mountHost();

    await organizations.refresh();

    expect(organizations.activeMember.value?.role).toBe('owner');
  });
});
