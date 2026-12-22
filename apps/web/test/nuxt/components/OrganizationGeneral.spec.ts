import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { clearNuxtState, useState } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrganizationsGeneral from '~~/modules/organizations/components/General.vue';

const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };

const update = vi.fn<(input: unknown) => Promise<{ data: unknown; error: unknown }>>();
const list = vi.fn<() => Promise<{ data: unknown[] }>>();

const getActiveMember = vi.fn<() => Promise<{ data: unknown; error: unknown }>>();

mockNuxtImport('useAuthClient', () => () => ({
  organization: { update, list, getActiveMember },
}));

async function mountGeneral(role: string) {
  useState('organizations:active').value = ACME;
  useState('organizations:active-member').value = { role };
  const wrapper = await mountSuspended(OrganizationsGeneral);
  const [name, slug] = wrapper.findAll('input');
  if (!name || !slug) throw new Error('The form has no fields.');
  return { wrapper, name, slug };
}

describe('Organization General', () => {
  beforeEach(() => {
    clearNuxtState();
    update.mockReset().mockResolvedValue({ data: ACME, error: null });
    list.mockReset().mockResolvedValue({ data: [ACME] });
    getActiveMember.mockReset().mockResolvedValue({ data: { role: 'owner' }, error: null });
  });

  it('saves the trimmed name and slug', async () => {
    const { wrapper, name, slug } = await mountGeneral('owner');

    await name.setValue('  Acme Labs ');
    await slug.setValue(' acme-labs ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(update).toHaveBeenCalledWith({
      data: { name: 'Acme Labs', slug: 'acme-labs' },
      organizationId: ACME.id,
    });
    expect(wrapper.text()).toContain('Organization saved.');
  });

  it('refuses a slug with a space and sends nothing', async () => {
    const { wrapper, slug } = await mountGeneral('admin');

    await slug.setValue('acme labs');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Use lowercase letters, numbers and hyphens.');
    expect(slug.attributes('aria-invalid')).toBe('true');
    expect(update).not.toHaveBeenCalled();
  });

  it('renames an Organization whose stored slug does not follow the rule', async () => {
    useState('organizations:active').value = { ...ACME, slug: 'Acme_Old' };
    useState('organizations:active-member').value = { role: 'owner' };
    const wrapper = await mountSuspended(OrganizationsGeneral);

    await wrapper.get('input').setValue('Acme Labs');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(update).toHaveBeenCalledWith({
      data: { name: 'Acme Labs', slug: 'Acme_Old' },
      organizationId: ACME.id,
    });
  });

  it('refuses an empty name', async () => {
    const { wrapper, name } = await mountGeneral('owner');

    await name.setValue('   ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Enter a name.');
    expect(update).not.toHaveBeenCalled();
  });

  it('says on the slug field that another Organization holds it', async () => {
    update.mockResolvedValue({ data: null, error: { code: 'ORGANIZATION_SLUG_ALREADY_TAKEN' } });
    const { wrapper, slug } = await mountGeneral('owner');

    await slug.setValue('northwind');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Another Organization already uses this slug.');
    expect(wrapper.text()).not.toContain('Organization saved.');
  });

  it('shows a member read-only fields and the reason', async () => {
    const { wrapper, name, slug } = await mountGeneral('member');

    expect(name.attributes('readonly')).toBeDefined();
    expect(slug.attributes('readonly')).toBeDefined();
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.text()).toContain('Only an owner or admin can change these values.');
  });

  it('says that the role did not load, and reads it again', async () => {
    useState('organizations:active').value = ACME;
    useState('organizations:active-member-failed').value = true;
    const wrapper = await mountSuspended(OrganizationsGeneral);
    expect(wrapper.text()).toContain('Your role did not load.');

    await wrapper.get('[data-retry]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).not.toContain('Your role did not load.');
    expect(wrapper.get('input').attributes('readonly')).toBeUndefined();
  });
});
