import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import AppSidebar from '~~/modules/shared/components/app/Sidebar.vue';

const state = vi.hoisted(() => ({ organizations: false, name: 'Acme' as string | null }));

mockNuxtImport(
  'useAuthCapabilities',
  () => () => Promise.resolve(computed(() => ({ organizations: state.organizations }))),
);
mockNuxtImport('useOrganizations', () => () => ({
  organizations: ref([]),
  activeMember: ref(null),
  setActive: vi.fn<(id: string) => Promise<void>>(),
  activeOrganization: computed(() => (state.name ? { id: 'org_a', name: state.name } : null)),
  refresh: vi.fn<() => Promise<void>>(() => Promise.resolve()),
}));
mockNuxtImport('useColorMode', () => () => ({ value: 'light', preference: 'light' }));
mockNuxtImport('useDashboardOverview', () => () => ({
  overview: ref({
    tasks: [],
    active: 0,
    queued: 0,
    awaitingApproval: 0,
    totalTokens: 0,
    costUsd: 0,
  }),
}));
mockNuxtImport('useUserSession', () => () => ({
  user: ref({ name: 'Ada', email: 'ada@example.test' }),
  loggedIn: computed(() => true),
  ready: computed(() => true),
  signOut: vi.fn<() => Promise<void>>(),
}));

async function footLink(): Promise<HTMLAnchorElement | null> {
  const wrapper = await mountSuspended(AppSidebar, { attachTo: document.body });
  await vi.waitFor(() => {
    expect(wrapper.find('aside a[href^="/organization"]').exists()).toBe(true);
  });
  return wrapper.get<HTMLAnchorElement>('aside a[href^="/organization"]').element;
}

describe('Sidebar Organization link', () => {
  beforeEach(() => {
    state.organizations = false;
    state.name = null;
    document.body.innerHTML = '';
  });

  it('is there with Organizations off, and leads to Deployment', async () => {
    const link = await footLink();

    expect(link?.getAttribute('href')).toBe('/organization/deployment');
    expect(link?.textContent).toContain('Organization');
  });

  it('leads to General with the Organization name when Organizations are on', async () => {
    state.organizations = true;
    state.name = 'Acme';
    const link = await footLink();

    expect(link?.getAttribute('href')).toBe('/organization/general');
    expect(link?.textContent).toContain('Acme');
  });
});
