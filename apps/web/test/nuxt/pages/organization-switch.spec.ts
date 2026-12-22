import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';

import GeneralPage from '~/pages/(dashboard)/organization/general.vue';
import MembersPage from '~/pages/(dashboard)/organization/members.vue';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const NORTHWIND = { id: 'org_b', name: 'Northwind', slug: 'northwind' };
const MEMBERS = [{ id: 'm2', role: 'member', user: { name: 'Lin', email: 'lin@acme.dev' } }];

type Answer = Promise<{ data: unknown; error: unknown }>;
const ok = (data: unknown): Answer => Promise.resolve({ data, error: null });
const update = vi.fn<() => Answer>();
const create = vi.fn<() => Answer>();

mockNuxtImport('useAuthClient', () => () => ({
  organization: {
    list: () => ok([ACME, NORTHWIND]),
    listMembers: () => ok({ members: MEMBERS }),
    getActiveMember: () => ok({ id: 'm1', role: 'owner' }),
    update,
  },
  invite: { list: () => ok({ invites: [] }), create },
}));
mockNuxtImport(
  'useAuthCapabilities',
  () => () => Promise.resolve(computed(() => ({ organizationInvitations: true }))),
);

const mounted: { unmount: () => void }[] = [];

async function mount(page: typeof MembersPage) {
  useState('organizations:active').value = ACME;
  useState('organizations:active-member').value = { id: 'm1', role: 'owner' };
  const wrapper = await mountSuspended(page, { attachTo: document.body });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

async function switchOrganization(): Promise<void> {
  useState('organizations:active').value = NORTHWIND;
  await flushPromises();
}

describe('Organization pages across a switch', () => {
  beforeEach(() => {
    clearNuxtState();
    update.mockReset().mockImplementation(() => ok(ACME));
    create.mockReset().mockImplementation(() => ok({ id: 'i1' }));
  });

  afterEach(() => {
    while (mounted.length > 0) mounted.pop()?.unmount();
  });

  it('keeps no typed address and no sent line on the next Organization', async () => {
    const wrapper = await mount(MembersPage);
    await wrapper.get('input[type="email"]').setValue('x@acme.dev');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('Invitation sent to x@acme.dev.');
    await wrapper.get('input[type="email"]').setValue('y@acme.dev');

    await switchOrganization();

    expect(wrapper.text()).not.toContain('Invitation sent to');
    expect(wrapper.get('input[type="email"]').element).toHaveProperty('value', '');
  });

  it('closes a removal that was asked for the previous Organization', async () => {
    const wrapper = await mount(MembersPage);
    await wrapper.get('tbody [aria-label="Remove Lin"]').trigger('click');
    await flushPromises();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

    await switchOrganization();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('does not say saved on the Organization switched to while the save ran', async () => {
    const save = Promise.withResolvers<{ data: unknown; error: unknown }>();
    update.mockReturnValue(save.promise);
    const wrapper = await mount(GeneralPage);
    await wrapper.get('form').trigger('submit');

    await switchOrganization();
    save.resolve({ data: ACME, error: null });
    await flushPromises();

    expect(wrapper.text()).not.toContain('Organization saved.');
  });
});
