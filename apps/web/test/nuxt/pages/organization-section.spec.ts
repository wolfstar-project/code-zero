import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, shallowRef } from 'vue';

import OrganizationPage from '~/pages/(dashboard)/organization.vue';

const state = vi.hoisted(() => ({
  organizations: false,
  installations: false,
  /** How `settings.get` answered: the Deployment page's own read. */
  settingsError: null as null | 'forbidden' | 'unavailable',
  path: '/organization/general',
  navigate: vi.fn<(to: string, options?: unknown) => Promise<void>>(),
}));

mockNuxtImport(
  'useAuthCapabilities',
  () => () =>
    Promise.resolve(
      computed(() => ({
        organizations: state.organizations,
        installations: state.installations,
      })),
    ),
);
mockNuxtImport('useSettings', () => () => ({
  view: shallowRef(state.settingsError === null ? { edition: 'cloud' } : null),
  error: shallowRef(state.settingsError),
  pending: shallowRef(false),
  refresh: () => Promise.resolve(),
  replace: () => {},
}));
mockNuxtImport('navigateTo', () => state.navigate);
mockNuxtImport('useRoute', () => () => ({ path: state.path }));

// The child page is not under test, and the real outlet cannot read the stubbed route.
const mountOptions = { attachTo: document.body, global: { stubs: { NuxtPage: true } } };

function tabNames(): string[] {
  return [...document.body.querySelectorAll('[role="tab"]')].map(
    (tab) => tab.textContent?.trim() ?? '',
  );
}

describe('Organization section tabs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.organizations = false;
    state.installations = false;
    state.settingsError = null;
    state.path = '/organization/deployment';
    document.body.innerHTML = '';
  });

  // The Nuxt test runtime is not the development server (`import.meta.dev` is false), so Billing
  // never shows here; `sections.test.ts` covers it.
  it('offers no General or Members when Organizations are off', async () => {
    await mountSuspended(OrganizationPage, mountOptions);

    expect(tabNames()).toEqual(['Deployment']);
  });

  it('sends General and Members to Deployment when Organizations are off', async () => {
    state.path = '/organization/members';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(state.navigate).toHaveBeenCalledWith('/organization/deployment', { replace: true });
  });

  it('offers General, Members and Deployment when Organizations are on', async () => {
    state.organizations = true;
    state.path = '/organization/general';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(tabNames()).toEqual(['General', 'Members', 'Deployment']);
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it('offers Installations where the deployment can connect the GitHub App', async () => {
    state.organizations = true;
    state.installations = true;
    state.path = '/organization/general';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(tabNames()).toEqual(['General', 'Members', 'Installations', 'Deployment']);
  });

  it('hides Deployment from a Member the server refuses the settings', async () => {
    state.organizations = true;
    state.settingsError = 'forbidden';
    state.path = '/organization/general';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(tabNames()).toEqual(['General', 'Members']);
  });

  it('keeps Deployment when the settings read fails for another reason', async () => {
    state.organizations = true;
    state.settingsError = 'unavailable';
    state.path = '/organization/general';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(tabNames()).toEqual(['General', 'Members', 'Deployment']);
  });

  it('draws no tab bar when the reader has no section to choose', async () => {
    state.settingsError = 'forbidden';
    await mountSuspended(OrganizationPage, mountOptions);

    expect(document.body.querySelector('[role="tablist"]')).toBeNull();
  });

  it('names the section in the document title', async () => {
    state.organizations = true;
    state.path = '/organization/members';
    await mountSuspended(OrganizationPage, mountOptions);

    await vi.waitFor(() => expect(document.title).toBe('Members · Code Zero'));
  });
});
