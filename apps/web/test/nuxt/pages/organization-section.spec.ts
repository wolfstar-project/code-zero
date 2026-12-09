import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';

import OrganizationPage from '~/pages/(dashboard)/organization.vue';

const state = vi.hoisted(() => ({
  organizations: false,
  path: '/organization/general',
  navigate: vi.fn<(to: string, options?: unknown) => Promise<void>>(),
}));

mockNuxtImport(
  'useAuthCapabilities',
  () => () => Promise.resolve(computed(() => ({ organizations: state.organizations }))),
);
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
    state.path = '/organization/deployment';
    document.body.innerHTML = '';
  });

  it('offers only Deployment when Organizations are off', async () => {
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
});
