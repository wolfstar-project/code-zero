import type { InstallationView, SelectedRepositoryView, VisibleRepository } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp, useState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RepositoriesChooser from '~~/modules/repositories/components/Chooser.vue';

const ORGANIZATION = 'org-acme';
const INSTALLATION: InstallationView = {
  id: 'inst-1',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};
const VISIBLE: VisibleRepository[] = [
  { externalId: '1', owner: 'acme', name: 'api', private: false, archived: false },
  { externalId: '2', owner: 'acme', name: 'web', private: true, archived: false },
  { externalId: '3', owner: 'acme', name: 'old', private: false, archived: true },
];
const CHOSEN: SelectedRepositoryView[] = [
  {
    id: 'repo-1',
    installationId: INSTALLATION.id,
    provider: 'github',
    owner: 'Acme',
    name: 'API',
    mode: 'suggest',
  },
];

const list = vi.fn<(input: unknown) => Promise<InstallationView[]>>();
const repositories = vi.fn<(input: unknown) => Promise<VisibleRepository[]>>();
const chosen = vi.fn<(input: unknown) => Promise<SelectedRepositoryView[]>>();
const select = vi.fn<(input: unknown) => Promise<SelectedRepositoryView[]>>();

const fakes = {
  $orpc: {
    installations: { list, repositories },
    organizationRepositories: { list: chosen, select },
  },
};

// The plugin provides the client as a read-only getter, so the app is wrapped instead.
mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' ? fakes.$orpc : Reflect.get(target, key, receiver),
  });
});

function setRole(role: string | null): void {
  useState<{ role: string } | null>('organizations:active-member').value =
    role === null ? null : { role };
}

/** The dialog is teleported to `document.body`. */
function body(selector: string): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(selector);
}

function saveButton(): HTMLButtonElement | null {
  return document.body.querySelector<HTMLButtonElement>('[data-save]');
}

function checkbox(name: string): HTMLElement {
  const label = [...document.body.querySelectorAll('label')].find((candidate) =>
    candidate.textContent?.includes(name),
  );
  const id = label?.getAttribute('for');
  const control = id === null || id === undefined ? null : document.getElementById(id);
  if (control === null) throw new Error(`No checkbox labelled ${name}`);
  return control;
}

/** Unmounted after each test, so the teleported dialog leaves the document the way Vue put it. */
const mounted: { unmount: () => void }[] = [];

async function mountChooser() {
  const wrapper = await mountSuspended(RepositoriesChooser, {
    props: { organizationId: ORGANIZATION, installationId: INSTALLATION.id, open: true },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe('RepositoriesChooser', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
  });

  beforeEach(() => {
    list.mockReset().mockResolvedValue([INSTALLATION]);
    repositories.mockReset().mockResolvedValue(VISIBLE);
    chosen.mockReset().mockResolvedValue(CHOSEN);
    select.mockReset().mockResolvedValue([]);
    setRole('owner');
    useNuxtApp()
      .vueApp.runWithContext(() => useQueryClient())
      .clear();
  });

  it('lists what the Installation can see and marks what is already chosen', async () => {
    await mountChooser();

    expect(repositories).toHaveBeenCalledWith({
      organizationId: ORGANIZATION,
      installationId: INSTALLATION.id,
    });
    const text = body('[role="dialog"]')?.textContent ?? '';
    expect(text).toContain('acme/api');
    expect(text).toContain('acme/web');
    // GitHub spells the owner and the repository as it likes: the match ignores case.
    expect(checkbox('acme/api').getAttribute('aria-checked')).toBe('true');
    expect(checkbox('acme/api').hasAttribute('disabled')).toBe(true);
    expect(checkbox('acme/web').getAttribute('aria-checked')).toBe('false');
  });

  it('saves the ticked repositories in observe Mode and says how many', async () => {
    select.mockResolvedValue([]);
    const wrapper = await mountChooser();

    checkbox('acme/web').click();
    checkbox('acme/old').click();
    await flushPromises();
    saveButton()?.click();
    await flushPromises();

    expect(select).toHaveBeenCalledWith({
      organizationId: ORGANIZATION,
      installationId: INSTALLATION.id,
      repositories: [
        { externalId: '2', mode: 'observe' },
        { externalId: '3', mode: 'observe' },
      ],
    });
    expect(wrapper.emitted('chosen')).toEqual([[2]]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });

  it('keeps Save disabled until one repository is ticked, and says so', async () => {
    await mountChooser();

    const save = saveButton();
    expect(save?.disabled).toBe(true);
    const hint = document.getElementById(save?.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toBe('Tick a repository to add it.');
  });

  it('shows BAD_GATEWAY as "GitHub could not be reached." and keeps the dialog open', async () => {
    select.mockRejectedValue(new ORPCError('BAD_GATEWAY', { message: 'upstream said no' }));
    const wrapper = await mountChooser();

    checkbox('acme/web').click();
    await flushPromises();
    saveButton()?.click();
    await flushPromises();

    const alert = body('[role="alert"]');
    expect(alert?.textContent).toBe('GitHub could not be reached.');
    expect(document.body.textContent).not.toContain('upstream said no');
    expect(wrapper.emitted('chosen')).toBeUndefined();
    expect(wrapper.emitted('update:open')).toBeUndefined();
  });

  it('says GitHub could not be reached when listing the repositories fails', async () => {
    repositories.mockRejectedValue(new ORPCError('BAD_GATEWAY'));

    await mountChooser();

    expect(body('[role="alert"]')?.textContent).toBe('GitHub could not be reached.');
  });

  it('mounts and loads nothing for a Member who does not manage the Organization', async () => {
    setRole('member');

    await mountChooser();

    expect(body('[role="dialog"]')).toBeNull();
    expect(list).not.toHaveBeenCalled();
    expect(repositories).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });
});
