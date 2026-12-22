import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import OrganizationsInviteForm from '~~/modules/organizations/components/InviteForm.vue';
import OrganizationsMemberList from '~~/modules/organizations/components/MemberList.vue';

import { useOrganizations } from '../../../modules/organizations/composables/useOrganizations.js';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const MEMBERS = [
  { id: 'm1', role: 'owner', user: { name: 'Mara', email: 'mara@acme.dev' } },
  { id: 'm2', role: 'member', user: { name: 'Lin', email: 'lin@acme.dev' } },
];
const INVITES = [
  { id: 'i1', email: 'new@acme.dev', organizationRole: 'admin', status: 'pending' },
  { id: 'i2', email: 'late@acme.dev', organizationRole: 'member', status: 'expired' },
];

type Answer = Promise<{ data: unknown; error: unknown }>;
const listMembers = vi.fn<(input: unknown) => Answer>();
const updateMemberRole = vi.fn<(input: unknown) => Answer>();
const removeMember = vi.fn<(input: unknown) => Answer>();
const listInvites = vi.fn<(input: unknown) => Answer>();
const revoke = vi.fn<(input: unknown) => Answer>();
const create = vi.fn<(input: unknown) => Answer>();
const setActive = vi.fn<(input: unknown) => Answer>();
const getActiveMember = vi.fn<() => Answer>();

mockNuxtImport('useAuthClient', () => () => ({
  organization: {
    listMembers,
    updateMemberRole,
    removeMember,
    setActive,
    getActiveMember,
  },
  invite: { list: listInvites, revoke, create },
}));

const mounted: { unmount: () => void }[] = [];

async function mountList(role: string, ownId = 'm1') {
  useState('organizations:active').value = ACME;
  useState('organizations:active-member').value = { id: ownId, role };
  const wrapper = await mountSuspended(OrganizationsMemberList, {
    props: { invitable: true },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

/** The desktop table; the phone list repeats its rows. */
function rowOf(wrapper: Awaited<ReturnType<typeof mountList>>, email: string) {
  const row = wrapper.findAll('tbody tr').find((candidate) => candidate.text().includes(email));
  if (!row) throw new Error(`No row for ${email}.`);
  return row;
}

async function press(element: Element, key = 'Enter'): Promise<void> {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await flushPromises();
}

function inBody(selector: string, text: string): HTMLElement {
  const found = [...document.body.querySelectorAll<HTMLElement>(selector)].find(
    (element) => element.textContent.trim() === text,
  );
  if (!found) throw new Error(`No ${selector} with the text ${text}.`);
  return found;
}

describe('Organization Members', () => {
  beforeEach(() => {
    clearNuxtState();
    listMembers.mockReset().mockResolvedValue({ data: { members: MEMBERS }, error: null });
    updateMemberRole.mockReset().mockResolvedValue({ data: {}, error: null });
    removeMember.mockReset().mockResolvedValue({ data: {}, error: null });
    listInvites.mockReset().mockResolvedValue({ data: { invites: INVITES }, error: null });
    revoke.mockReset().mockResolvedValue({ data: { revoked: true }, error: null });
    create.mockReset().mockResolvedValue({ data: { id: 'i9' }, error: null });
    setActive.mockReset();
    getActiveMember.mockReset().mockResolvedValue({ data: { role: 'owner' }, error: null });
  });

  afterEach(() => {
    while (mounted.length > 0) mounted.pop()?.unmount();
  });

  it('shows the name, email and translated role of each Member', async () => {
    const wrapper = await mountList('member');

    expect(rowOf(wrapper, 'mara@acme.dev').text()).toContain('Mara');
    expect(rowOf(wrapper, 'mara@acme.dev').text()).toContain('Owner');
    expect(rowOf(wrapper, 'lin@acme.dev').text()).toContain('Member');
  });

  it('offers a member no role control, no removal and no Invitations', async () => {
    const wrapper = await mountList('member');

    expect(wrapper.find('[role="combobox"]').exists()).toBe(false);
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Actions');
    expect(listInvites).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Only an owner or admin can change roles and remove Members.');
  });

  it('lets an owner change a role', async () => {
    const wrapper = await mountList('owner');
    const trigger = rowOf(wrapper, 'lin@acme.dev').get('[role="combobox"]').element;

    (trigger as HTMLElement).focus();
    await press(trigger);
    await press(inBody('[role="option"]', 'Admin'));

    expect(updateMemberRole).toHaveBeenCalledWith({
      memberId: 'm2',
      role: 'admin',
      organizationId: ACME.id,
    });
    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it('keeps an owner out of reach of an admin', async () => {
    const wrapper = await mountList('admin');

    const owner = rowOf(wrapper, 'mara@acme.dev');
    expect(owner.find('[role="combobox"]').exists()).toBe(false);
    expect(owner.find('button').exists()).toBe(false);
  });

  it('removes a Member only after a confirmation', async () => {
    const wrapper = await mountList('owner');

    await rowOf(wrapper, 'lin@acme.dev').get('[aria-label="Remove Lin"]').trigger('click');
    await flushPromises();
    expect(removeMember).not.toHaveBeenCalled();

    inBody('[role="dialog"] button', 'Remove').click();
    await flushPromises();

    expect(removeMember).toHaveBeenCalledWith({ memberIdOrEmail: 'm2', organizationId: ACME.id });
  });

  it('lists pending Invitations and cancels one', async () => {
    const wrapper = await mountList('owner');

    expect(listInvites).toHaveBeenCalledWith({
      query: {
        organizationId: ACME.id,
        kind: 'org-join',
        type: 'private',
        status: 'pending',
        limit: 100,
      },
    });
    expect(wrapper.text()).toContain('new@acme.dev');
    expect(wrapper.text()).not.toContain('late@acme.dev');

    listInvites.mockResolvedValue({ data: { invites: [] }, error: null });
    await wrapper.get('[aria-label="Cancel the Invitation for new@acme.dev"]').trigger('click');
    await flushPromises();

    expect(revoke).toHaveBeenCalledWith({ inviteId: 'i1' });
    expect(wrapper.text()).not.toContain('new@acme.dev');
  });

  it('offers the invite form to an owner and not to a member', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member').value = { role: 'member' };
    const wrapper = await mountSuspended(OrganizationsInviteForm);
    expect(wrapper.find('form').exists()).toBe(false);

    useState('organizations:active-member').value = { role: 'owner' };
    await flushPromises();

    expect(wrapper.find('form').exists()).toBe(true);
  });

  it('offers an owner no removal of their own row', async () => {
    const owners = MEMBERS.map((row) => ({ ...row, role: 'owner' }));
    listMembers.mockResolvedValue({ data: { members: owners }, error: null });
    const wrapper = await mountList('owner', 'm2');

    expect(rowOf(wrapper, 'lin@acme.dev').find('[aria-label="Remove Lin"]').exists()).toBe(false);
    expect(rowOf(wrapper, 'mara@acme.dev').find('[aria-label="Remove Mara"]').exists()).toBe(true);
  });

  it('drops a row whose cancel failed because it is gone, and keeps the error', async () => {
    revoke.mockResolvedValue({ data: null, error: { code: 'INVITE_NOT_FOUND' } });
    const wrapper = await mountList('owner');
    listInvites.mockResolvedValue({ data: { invites: [] }, error: null });

    await wrapper.get('[aria-label="Cancel the Invitation for new@acme.dev"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).not.toContain('new@acme.dev');
    expect(useState('organizations:error').value).toBe('organizations.errors.generic');
  });

  it('does not say there is no Invitation when the read failed', async () => {
    listInvites.mockResolvedValue({ data: null, error: { code: 'BOOM' } });

    const wrapper = await mountList('owner');

    expect(wrapper.text()).not.toContain('No pending Invitation.');
    expect(useState('organizations:error').value).toBe('organizations.errors.generic');
  });

  it('keeps the invite button idle while another action runs', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member').value = { role: 'owner' };
    useState('organizations:pending').value = true;

    const wrapper = await mountSuspended(OrganizationsInviteForm);

    expect(wrapper.get('button[type="submit"]').text()).toBe('Send invitation');
  });

  it('asks for no Invitations of an Organization where the reader is a member', async () => {
    const northwind = { id: 'org_b', name: 'Northwind', slug: 'northwind' };
    const host = await mountSuspended(
      defineComponent({
        setup: () => ({ organizations: useOrganizations() }),
        render: () => h('div'),
      }),
    );
    await mountList('owner');
    listInvites.mockClear().mockResolvedValue({ data: null, error: { code: 'FORBIDDEN' } });
    setActive.mockResolvedValue({ data: northwind, error: null });
    getActiveMember.mockResolvedValue({ data: { role: 'member' }, error: null });

    await host.vm.organizations.setActive(northwind.id);
    await flushPromises();

    expect(listInvites).not.toHaveBeenCalled();
    expect(useState('organizations:error').value).toBeNull();
  });

  it('gives no sent line beside a later failed send', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member').value = { role: 'owner' };
    const wrapper = await mountSuspended(OrganizationsInviteForm);
    await wrapper.get('input[type="email"]').setValue('x@acme.dev');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('Invitation sent to x@acme.dev.');

    create.mockResolvedValue({ data: null, error: { code: 'BOOM' } });
    await wrapper.get('input[type="email"]').setValue('y@acme.dev');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).not.toContain('Invitation sent to');
  });

  it('says once, in the Member list, that the role did not load', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member-failed').value = true;
    const form = await mountSuspended(OrganizationsInviteForm);
    mounted.push(form);
    await flushPromises();
    expect(form.text()).toBe('');
  });

  it('says in the Member list that the role did not load, and reads it again', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member-failed').value = true;
    const wrapper = await mountSuspended(OrganizationsMemberList);
    mounted.push(wrapper);
    await flushPromises();
    expect(wrapper.text()).toContain('Your role did not load.');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).not.toContain('Your role did not load.');
  });

  it('does not say there are no Members while the read is pending', async () => {
    listMembers.mockReturnValue(new Promise(() => {}));

    const wrapper = await mountList('owner');

    expect(wrapper.text()).not.toContain('This organization has no members yet.');
    expect(wrapper.text()).toContain('Loading Members');
  });

  it('says that the Members did not load, and reads them again', async () => {
    listMembers.mockResolvedValueOnce({ data: null, error: { code: 'BOOM' } });
    const wrapper = await mountList('owner');
    expect(wrapper.text()).not.toContain('This organization has no members yet.');
    expect(wrapper.text()).toContain('The Members did not load.');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(rowOf(wrapper, 'lin@acme.dev').text()).toContain('Lin');
  });
});
