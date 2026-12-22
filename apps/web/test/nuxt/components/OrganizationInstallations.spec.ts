import type { InstallationView, SelectedRepositoryView, VisibleRepository } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';

import InstallationsPage from '~/pages/(dashboard)/organization/installations.vue';

const ORGANIZATION = { id: 'org-acme', name: 'Acme', slug: 'acme' };
const ACME: InstallationView = {
  id: 'inst-acme',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};
const NORTHWIND: InstallationView = {
  ...ACME,
  id: 'inst-northwind',
  externalId: '200',
  accountLogin: 'northwind',
  suspended: true,
};
const CHOSEN: SelectedRepositoryView[] = [
  {
    id: 'repo-1',
    installationId: ACME.id,
    provider: 'github',
    owner: 'acme',
    name: 'api',
    mode: 'observe',
  },
  {
    id: 'repo-2',
    installationId: NORTHWIND.id,
    provider: 'github',
    owner: 'northwind',
    name: 'docs',
    mode: 'observe',
  },
];
const GRANTED: VisibleRepository[] = [
  { externalId: '1', owner: 'acme', name: 'api', private: false, archived: false },
  { externalId: '4', owner: 'acme', name: 'site', private: false, archived: false },
];
const INSTALL_URL = 'https://github.com/apps/code-zero/installations/new?state=signed';

const state = vi.hoisted(() => ({ installations: true, organizations: true }));
const list = vi.fn<(input: unknown) => Promise<InstallationView[]>>();
const repositories = vi.fn<(input: unknown) => Promise<VisibleRepository[]>>();
const start = vi.fn<(input: unknown) => Promise<{ url: string }>>();
const chosen = vi.fn<(input: unknown) => Promise<SelectedRepositoryView[]>>();
const navigate = vi.hoisted(() =>
  vi.fn<(to: unknown, options?: unknown) => Promise<void>>(() => Promise.resolve()),
);

const fakes = {
  $orpc: {
    installations: { list, repositories, start },
    organizationRepositories: { list: chosen, select: vi.fn() },
  },
};

mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' ? fakes.$orpc : Reflect.get(target, key, receiver),
  });
});
mockNuxtImport('navigateTo', () => navigate);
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

async function mountPage(role = 'owner') {
  useState<typeof ORGANIZATION | null>('organizations:active').value = ORGANIZATION;
  useState<{ role: string } | null>('organizations:active-member').value = { role };
  const wrapper = await mountSuspended(InstallationsPage, { attachTo: document.body });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountPage>>;

/** The desktop table; the phone list repeats its rows. */
function rowOf(wrapper: Wrapper, account: string) {
  const row = wrapper
    .findAll('tbody tr')
    .find((candidate) => candidate.get('td').text() === account);
  if (!row) throw new Error(`No row for ${account}.`);
  return row;
}

function button(scope: Pick<Wrapper, 'findAll'>, text: string) {
  const found = scope.findAll('button').find((candidate) => candidate.text() === text);
  if (!found) throw new Error(`No button with the text ${text}.`);
  return found;
}

/** The visible text a control names as its description. */
function description(element: Element): string {
  const id = element.getAttribute('aria-describedby') ?? '';
  return document.getElementById(id)?.textContent.trim() ?? '';
}

describe('Organization Installations', () => {
  beforeEach(() => {
    state.installations = true;
    state.organizations = true;
    list.mockReset().mockResolvedValue([ACME, NORTHWIND]);
    repositories.mockReset().mockResolvedValue(GRANTED);
    start.mockReset().mockResolvedValue({ url: INSTALL_URL });
    chosen.mockReset().mockResolvedValue(CHOSEN);
    navigate.mockClear();
    useNuxtApp()
      .vueApp.runWithContext(() => useQueryClient())
      .clear();
  });

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
  });

  it('shows the account and the status of each Installation', async () => {
    const wrapper = await mountPage();

    expect(list).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id });
    expect(rowOf(wrapper, 'acme').text()).toContain('Active');
    expect(rowOf(wrapper, 'northwind').text()).toContain('Suspended');
  });

  it('loads what an Installation grants only when a manager opens its list', async () => {
    const wrapper = await mountPage('admin');
    expect(repositories).not.toHaveBeenCalled();

    const toggle = button(rowOf(wrapper, 'acme'), 'Show repositories');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    await flushPromises();

    expect(repositories).toHaveBeenCalledWith({
      organizationId: ORGANIZATION.id,
      installationId: ACME.id,
    });
    expect(repositories).toHaveBeenCalledTimes(1);
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(toggle.text()).toBe('2 repositories');
    expect(rowOf(wrapper, 'acme').text()).toContain('acme/api');
    expect(rowOf(wrapper, 'acme').text()).toContain('acme/site');
  });

  it('says that the list of an Installation did not load, and reads again on Retry', async () => {
    repositories.mockRejectedValueOnce(new ORPCError('BAD_GATEWAY'));
    const wrapper = await mountPage();

    await button(rowOf(wrapper, 'acme'), 'Show repositories').trigger('click');
    await flushPromises();
    expect(rowOf(wrapper, 'acme').text()).toContain('GitHub could not be reached.');

    await button(rowOf(wrapper, 'acme'), 'Retry').trigger('click');
    await flushPromises();

    expect(rowOf(wrapper, 'acme').text()).toContain('acme/site');
  });

  it('asks GitHub nothing about a suspended Installation and offers no chooser for it', async () => {
    const wrapper = await mountPage();

    const row = rowOf(wrapper, 'northwind');
    expect(row.findAll('button').map((candidate) => candidate.text())).toEqual([
      'Choose repositories',
    ]);
    const choose = button(row, 'Choose repositories');
    expect(choose.attributes('disabled')).toBeDefined();
    expect(description(choose.element)).toBe(
      'To choose repositories of a suspended Installation, resume it on GitHub.',
    );
  });

  it('gives a member the chosen repositories without asking what is granted', async () => {
    const wrapper = await mountPage('member');

    const toggle = button(rowOf(wrapper, 'acme'), '1 chosen repository');
    await toggle.trigger('click');
    await flushPromises();

    expect(chosen).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id });
    expect(rowOf(wrapper, 'acme').text()).toContain('acme/api');
    expect(rowOf(wrapper, 'acme').text()).not.toContain('northwind/docs');
    expect(repositories).not.toHaveBeenCalled();
    const choose = button(rowOf(wrapper, 'acme'), 'Choose repositories');
    expect(choose.attributes('disabled')).toBeDefined();
    expect(description(choose.element)).toBe('Only an owner or admin can choose repositories.');
  });

  it('keeps the install button of a member disabled and says why', async () => {
    const wrapper = await mountPage('member');

    const install = button(wrapper, 'Install the GitHub App');
    expect(install.attributes('disabled')).toBeDefined();
    expect(description(install.element)).toBe('Ask an owner or admin to install the GitHub App');
  });

  it('goes to the address that start returns', async () => {
    const wrapper = await mountPage();

    await button(wrapper, 'Install the GitHub App').trigger('click');
    await flushPromises();

    expect(start).toHaveBeenCalledWith({ organizationId: ORGANIZATION.id });
    expect(navigate).toHaveBeenCalledWith(INSTALL_URL, { external: true });
  });

  it('stays and says so when the installation does not start', async () => {
    start.mockRejectedValue(new ORPCError('INTERNAL_SERVER_ERROR', { message: 'secret detail' }));
    const wrapper = await mountPage();

    await button(wrapper, 'Install the GitHub App').trigger('click');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('The Installation did not start. Try again.');
    expect(wrapper.text()).not.toContain('secret detail');
    expect(navigate).not.toHaveBeenCalled();
    expect(button(wrapper, 'Install the GitHub App').attributes('disabled')).toBeUndefined();
  });

  it('does not leave for the address of an Organization that is no longer active', async () => {
    let answer: (value: { url: string }) => void = () => {};
    start.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const wrapper = await mountPage();
    await button(wrapper, 'Install the GitHub App').trigger('click');

    useState('organizations:active').value = { id: 'org-other', name: 'Other', slug: 'other' };
    await flushPromises();
    answer({ url: INSTALL_URL });
    await flushPromises();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the chooser of the Installation for a manager', async () => {
    const wrapper = await mountPage();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    await button(rowOf(wrapper, 'acme'), 'Choose repositories').trigger('click');
    await flushPromises();

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('acme/site');
    expect(repositories).toHaveBeenCalledWith({
      organizationId: ORGANIZATION.id,
      installationId: ACME.id,
    });
  });

  it('says when there is no Installation yet', async () => {
    list.mockResolvedValue([]);

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('No Installation yet');
    expect(button(wrapper, 'Install the GitHub App').exists()).toBe(true);
  });

  it('shows the CLI path and reads nothing without the installation service', async () => {
    state.installations = false;

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('Connect a repository through the CLI or the configuration.');
    expect(wrapper.findAll('button')).toEqual([]);
    expect(list).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });
});
