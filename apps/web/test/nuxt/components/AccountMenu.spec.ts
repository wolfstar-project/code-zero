import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { useNuxtApp } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref } from 'vue';
import AppAccountMenu from '~~/modules/shared/components/app/AccountMenu.vue';

interface MockUser {
  name: string;
  email: string;
}

const MARA: MockUser = { name: 'Mara Okafor', email: 'mara@acme.dev' };
const ACME = { id: 'org_a', name: 'Acme', slug: 'acme' };
const NORTHWIND = { id: 'org_b', name: 'Northwind', slug: 'northwind' };

const mockUser = ref<MockUser | null>(MARA);
const signOut = vi.fn<() => Promise<void>>(() => Promise.resolve());
const setActive = vi.fn<(id: string) => Promise<void>>(() => Promise.resolve());
const activeOrganization = ref<typeof ACME | null>(ACME);
const organizations = ref([ACME, NORTHWIND]);
const activeMember = ref<{ role: string } | null>({ role: 'owner' });
const colorMode = reactive({ value: 'light', preference: 'light' });

mockNuxtImport('useUserSession', () => () => ({
  user: mockUser,
  loggedIn: computed(() => mockUser.value !== null),
  ready: computed(() => true),
  signOut,
}));
mockNuxtImport('useOrganizations', () => () => ({
  organizations,
  activeOrganization,
  activeMember,
  setActive,
  refresh: vi.fn<() => Promise<void>>(() => Promise.resolve()),
}));
mockNuxtImport('useColorMode', () => () => colorMode);

/** Every overlay is teleported to `document.body`. */
function menuItems(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
}

function menuLabels(): string[] {
  return menuItems().map((item) => item.textContent.trim());
}

/** Wrappers mounted by the spec in flight, unmounted after it so no menu outlives its spec. */
const mounted: { unmount: () => void }[] = [];

async function mountMenu(): Promise<Awaited<ReturnType<typeof mountSuspended>>> {
  const wrapper = await mountSuspended(AppAccountMenu, { attachTo: document.body });
  mounted.push(wrapper);
  return wrapper;
}

async function openMenu(): Promise<void> {
  const wrapper = await mountMenu();
  const trigger = wrapper.get('button').element;
  trigger.focus();
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await vi.waitFor(() => {
    if (menuItems().length === 0) throw new Error('The menu did not open.');
  });
}

async function choose(label: string): Promise<void> {
  const item = menuItems().find((candidate) => candidate.textContent.trim() === label);
  if (!item) throw new Error(`The menu has no entry ${label}.`);
  item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}

describe('AccountMenu', () => {
  beforeEach(() => {
    mockUser.value = MARA;
    activeOrganization.value = ACME;
    organizations.value = [ACME, NORTHWIND];
    activeMember.value = { role: 'owner' };
    colorMode.value = 'light';
    setActive.mockClear();
    signOut.mockClear();
  });

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
  });

  it('opens upward with the Organizations, User settings and Sign out', async () => {
    await openMenu();

    expect(menuLabels()).toEqual([
      'Acme',
      'Northwind',
      'User settings',
      'Dark theme',
      'Italiano',
      'Sign out',
    ]);
    expect(document.body.querySelector('[role="menu"]')?.getAttribute('data-side')).toBe('top');
  });

  it('marks the active Organization and no other', async () => {
    await openMenu();

    const [acme, northwind] = menuItems();
    expect(acme?.getAttribute('aria-checked')).toBe('true');
    expect(northwind?.getAttribute('aria-checked')).toBe('false');
  });

  it('switches the active Organization from its entry', async () => {
    await openMenu();

    await choose('Northwind');

    await vi.waitFor(() => {
      expect(setActive).toHaveBeenCalledTimes(1);
    });
    expect(setActive).toHaveBeenCalledWith('org_b');
  });

  it('offers the other colour scheme', async () => {
    colorMode.value = 'dark';
    await openMenu();

    expect(menuLabels()).toContain('Light theme');
  });

  it('signs out from its entry', async () => {
    await openMenu();

    await choose('Sign out');

    await vi.waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  it('shows the role and the Organization under the name', async () => {
    const wrapper = await mountMenu();

    expect(wrapper.text()).toContain('Mara Okafor');
    expect(wrapper.text()).toContain('owner · Acme');
  });

  it('shows the email under the name when the deployment has no Organizations', async () => {
    organizations.value = [];
    activeOrganization.value = null;
    activeMember.value = null;

    const wrapper = await mountMenu();

    expect(wrapper.text()).toContain('mara@acme.dev');
  });

  it('renders nothing for a signed-out visitor', async () => {
    mockUser.value = null;

    const wrapper = await mountMenu();

    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('switches the language from its entry', async () => {
    await openMenu();

    await choose('Italiano');

    const { $i18n } = useNuxtApp();
    await vi.waitFor(() => {
      expect($i18n.locale.value).toBe('it');
    });
    // The Nuxt app is shared across the specs in this file, so restore the default locale.
    await $i18n.setLocale('en');
  });
});
