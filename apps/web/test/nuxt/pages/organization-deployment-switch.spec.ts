import type { SettingsView } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState, useState } from 'nuxt/app';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import SettingsPage from '~/pages/(dashboard)/organization/deployment.vue';

import { useOrganizations } from '../../../modules/organizations/composables/useOrganizations.js';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const NORTHWIND = { id: 'org_b', name: 'Northwind', slug: 'northwind' };

const VIEW: SettingsView = {
  edition: 'cloud',
  services: [],
  plan: null,
  organization: null,
  bounds: {
    maxConcurrentTasks: { minimum: 1, maximum: 64 },
    commandTimeoutMinutes: { minimum: 1, maximum: 1440 },
  },
};

const get = vi.fn<() => Promise<SettingsView>>();

mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' ? { settings: { get } } : Reflect.get(target, key, receiver),
  });
});
mockNuxtImport('useAuthClient', () => () => ({
  organization: {
    setActive: () => Promise.resolve({ data: NORTHWIND, error: null }),
    listMembers: () => Promise.resolve({ data: { members: [] }, error: null }),
    getActiveMember: () => Promise.resolve({ data: { role: 'owner' }, error: null }),
  },
}));

const Host = defineComponent({
  setup: () => ({ organizations: useOrganizations() }),
  render: () => h('div'),
});

describe('deployment settings across an Organization switch', () => {
  it('shows the settings of the new Organization, and no error', async () => {
    clearNuxtState();
    useState('organizations:active').value = ACME;
    get.mockResolvedValue(VIEW);
    const host = await mountSuspended(Host);
    const page = await mountSuspended(SettingsPage);
    await flushPromises();

    const answer = Promise.withResolvers<SettingsView>();
    get.mockReturnValue(answer.promise);
    await host.vm.organizations.setActive(NORTHWIND.id);
    answer.resolve(VIEW);
    await flushPromises();

    expect(page.text()).toContain('Plan limits');
    expect(page.text()).not.toContain('The settings could not be read');
  });
});
