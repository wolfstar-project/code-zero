import type { AuthCapabilities } from '@code-zero/auth/config';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
// Imported explicitly rather than relying on Nuxt auto-imports: the plain `tsc` pass over test/**
// does not see the generated auto-import declarations that `vue-tsc` does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';

import UserSettingsPage from '~/pages/(dashboard)/settings/[section].vue';

import { useModalDialogOpen } from '../../../modules/shared/composables/useAppShortcuts.js';

/**
 * The overlay drives Better Auth through `useAuthClientAction`, which `/api/auth/**` would answer.
 * The fetch stub in `test/nuxt/setup.ts` keeps that route off the network, so the handle is
 * rebuilt here over a fake client: what a spec asserts is the call the client received.
 */
const state = vi.hoisted(() => ({
  section: 'profile',
  twoFactor: true,
  navigate: vi.fn<(to: string, options?: unknown) => Promise<void>>(),
  fetchSession: vi.fn<(options?: unknown) => Promise<void>>(),
  sessions: [] as {
    id: string;
    token: string;
    userAgent: string | null;
    createdAt: string;
  }[],
  client: {
    listSessions: vi.fn<() => Promise<unknown>>(),
    revokeSession: vi.fn<(input: { token: string }) => Promise<unknown>>(),
    revokeOtherSessions: vi.fn<() => Promise<unknown>>(),
    updateUser: vi.fn<(input: unknown) => Promise<unknown>>(),
    changePassword: vi.fn<(input: unknown) => Promise<unknown>>(),
    twoFactor: {
      enable: vi.fn<(input: unknown) => Promise<unknown>>(),
      verifyTotp: vi.fn<(input: unknown) => Promise<unknown>>(),
      disable: vi.fn<(input: unknown) => Promise<unknown>>(),
    },
  },
}));

mockNuxtImport('useAuthClientAction', () => (select: (client: unknown) => unknown) => {
  const status = ref<'idle' | 'pending' | 'success' | 'error'>('idle');
  const error = ref<{ code: string; status: number } | null>(null);
  const data = ref<unknown>(null);
  return {
    status,
    error,
    data,
    execute: async (...args: unknown[]) => {
      status.value = 'pending';
      const method = select(state.client) as (...input: unknown[]) => Promise<{
        data: unknown;
        error: { code: string; status: number } | null;
      }>;
      const result = await method(...args);
      data.value = result;
      error.value = result.error;
      status.value = result.error ? 'error' : 'success';
    },
  };
});
mockNuxtImport(
  'useAuthCapabilities',
  () => () =>
    Promise.resolve(
      computed(() => ({ twoFactor: state.twoFactor }) as unknown as AuthCapabilities),
    ),
);
// Module scope, read only when a component sets up: a spec flips `twoFactorEnabled` the way a
// refetched session would.
const sessionUser = ref({ name: 'Ada', email: 'ada@example.test', twoFactorEnabled: false });
mockNuxtImport('useUserSession', () => () => ({
  session: ref({ id: 's1' }),
  user: sessionUser,
  fetchSession: state.fetchSession,
}));
mockNuxtImport('navigateTo', () => state.navigate);
// Mocked rather than reached through `mountSuspended`'s `route` option: a real navigation runs the
// auth module's global middleware, which needs the full session state this spec stubs out.
mockNuxtImport('useRoute', () => () => ({ params: { section: state.section } }));

function bodyQuery(selector: string): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(selector);
}

async function openSettings(section: string) {
  state.section = section;
  const wrapper = await mountSuspended(UserSettingsPage, { attachTo: document.body });
  await vi.waitFor(() => {
    expect(bodyQuery('[role="dialog"]')).not.toBeNull();
  });
  return wrapper;
}

function tab(name: string): HTMLElement {
  const found = [...document.body.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (candidate) => candidate.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No tab named ${name}.`);
  return found;
}

describe('user settings overlay', () => {
  beforeEach(() => {
    state.twoFactor = true;
    state.sessions = [
      {
        id: 's1',
        token: 'token-current',
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 's2',
        token: 'token-other',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/133.0',
        createdAt: '2026-12-02T10:00:00.000Z',
      },
    ];
    vi.clearAllMocks();
    sessionUser.value = { name: 'Ada', email: 'ada@example.test', twoFactorEnabled: false };
    state.fetchSession.mockResolvedValue();
    state.client.listSessions.mockImplementation(() =>
      Promise.resolve({ data: state.sessions, error: null }),
    );
    state.client.revokeSession.mockResolvedValue({ data: { status: true }, error: null });
    state.client.revokeOtherSessions.mockResolvedValue({ data: { status: true }, error: null });
    state.client.updateUser.mockResolvedValue({ data: { status: true }, error: null });
    window.history.replaceState({ back: '/audit' }, '');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens the requested section in a full-screen overlay', async () => {
    await openSettings('sessions');

    const dialog = bodyQuery('[role="dialog"]');
    expect(dialog?.textContent).toContain('User settings');
    expect(dialog?.getAttribute('aria-labelledby')).not.toBeNull();
    expect(tab('Sessions').getAttribute('aria-selected')).toBe('true');
    expect(tab('Profile').getAttribute('aria-selected')).toBe('false');
    await vi.waitFor(() => {
      expect(dialog?.textContent).toContain('This session');
    });
    expect(dialog?.textContent).toContain('Chrome on Linux');
  });

  it('stands the app shortcuts down while it is open and restores them on close', async () => {
    const modalOpen = useModalDialogOpen();
    modalOpen.value = false;

    const wrapper = await openSettings('profile');
    expect(modalOpen.value).toBe(true);

    wrapper.unmount();
    expect(modalOpen.value).toBe(false);
  });

  it('changes the URL when another section is chosen', async () => {
    await openSettings('profile');

    tab('Security').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    tab('Security').click();

    await vi.waitFor(() => {
      expect(state.navigate).toHaveBeenCalledWith('/settings/security', { replace: true });
    });
  });

  it('closes with Esc to the page it opened over', async () => {
    await openSettings('profile');

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );

    await vi.waitFor(() => {
      expect(state.navigate).toHaveBeenCalledWith('/audit');
    });
  });

  it('closes to the Inbox when the page it opened over is not a local path', async () => {
    window.history.replaceState({ back: '//evil.test' }, '');
    await openSettings('profile');

    bodyQuery('button[aria-label="Close"]')?.click();

    await vi.waitFor(() => {
      expect(state.navigate).toHaveBeenCalledWith('/');
    });
  });

  it('shows two-factor authentication when the deployment offers it', async () => {
    await openSettings('security');

    expect(bodyQuery('[role="dialog"]')?.textContent).toContain('Two-factor authentication');
  });

  it('hides two-factor when the deployment turns it off', async () => {
    state.twoFactor = false;
    await openSettings('security');

    const text = bodyQuery('[role="dialog"]')?.textContent ?? '';
    expect(text).toContain('Change password');
    expect(text).not.toContain('Two-factor authentication');
  });

  it('saves a changed name through updateUser', async () => {
    await openSettings('profile');

    const input = bodyQuery('input[autocomplete="name"]') as HTMLInputElement;
    expect(input.value).toBe('Ada');
    input.value = 'Ada Lovelace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    bodyQuery('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(state.client.updateUser).toHaveBeenCalledWith({ name: 'Ada Lovelace' });
    });
  });

  it('shows the enrolment, not "on", after enable, and verifies the entered code', async () => {
    state.client.twoFactor.enable.mockResolvedValue({
      data: {
        method: 'totp',
        totpURI: 'otpauth://totp/Code:ada@example.test?secret=JBSWY3DP&issuer=Code',
        backupCodes: ['aaaa-1111', 'bbbb-2222'],
      },
      error: null,
    });
    state.client.twoFactor.verifyTotp.mockResolvedValue({ data: { status: true }, error: null });
    await openSettings('security');

    const passwordInputs = document.body.querySelectorAll<HTMLInputElement>(
      'input[autocomplete="current-password"]',
    );
    const confirm = passwordInputs[passwordInputs.length - 1] as HTMLInputElement;
    confirm.value = 'correct horse';
    confirm.dispatchEvent(new Event('input', { bubbles: true }));
    const forms = document.body.querySelectorAll('form');
    forms[forms.length - 1]?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')?.textContent).toContain('JBSWY3DP');
    });
    const text = bodyQuery('[role="dialog"]')?.textContent ?? '';
    expect(state.client.twoFactor.enable).toHaveBeenCalledWith({ password: 'correct horse' });
    expect(text).toContain('aaaa-1111');
    expect(text).not.toContain('Two-factor authentication is on.');

    const code = bodyQuery('input[autocomplete="one-time-code"]') as HTMLInputElement;
    code.value = '123456';
    code.dispatchEvent(new Event('input', { bubbles: true }));
    const enrol = document.body.querySelectorAll('form');
    enrol[enrol.length - 1]?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() => {
      expect(state.client.twoFactor.verifyTotp).toHaveBeenCalledWith({ code: '123456' });
    });
  });

  it('changes the password and signs out the other sessions', async () => {
    state.client.changePassword.mockResolvedValue({ data: { status: true }, error: null });
    await openSettings('security');

    const current = bodyQuery('input[autocomplete="current-password"]') as HTMLInputElement;
    current.value = 'old-password';
    current.dispatchEvent(new Event('input', { bubbles: true }));
    const next = bodyQuery('input[autocomplete="new-password"]') as HTMLInputElement;
    next.value = 'new-password-123';
    next.dispatchEvent(new Event('input', { bubbles: true }));
    bodyQuery('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(state.client.changePassword).toHaveBeenCalledWith({
        currentPassword: 'old-password',
        newPassword: 'new-password-123',
        revokeOtherSessions: true,
      });
    });
  });

  it('revokes another session and keeps the current one', async () => {
    await openSettings('sessions');
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')?.textContent).toContain('Firefox');
    });

    const revoke = [...document.body.querySelectorAll<HTMLElement>('button')].filter(
      (button) => button.textContent?.trim() === 'Revoke',
    );
    expect(revoke).toHaveLength(1);
    revoke[0]?.click();

    await vi.waitFor(() => {
      expect(state.client.revokeSession).toHaveBeenCalledWith({ token: 'token-other' });
    });
    expect(state.client.revokeSession).not.toHaveBeenCalledWith({ token: 'token-current' });
    expect(bodyQuery('[role="dialog"]')?.textContent).toContain('This session');
  });

  it('hides the revoke controls when the current session is the only one', async () => {
    state.sessions = state.sessions.slice(0, 1);
    await openSettings('sessions');
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')?.textContent).toContain('This session');
    });

    const text = bodyQuery('[role="dialog"]')?.textContent ?? '';
    expect(text).not.toContain('Revoke');
  });

  describe('turning two-factor off', () => {
    async function submitDisable(password: string) {
      await openSettings('security');
      await vi.waitFor(() => {
        expect(bodyQuery('[role="dialog"]')?.textContent).toContain(
          'Two-factor authentication is on.',
        );
      });
      const inputs = document.body.querySelectorAll<HTMLInputElement>(
        'input[autocomplete="current-password"]',
      );
      const confirm = inputs[inputs.length - 1] as HTMLInputElement;
      confirm.value = password;
      confirm.dispatchEvent(new Event('input', { bubbles: true }));
      const forms = document.body.querySelectorAll('form');
      forms[forms.length - 1]?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    }

    beforeEach(() => {
      sessionUser.value = { name: 'Ada', email: 'ada@example.test', twoFactorEnabled: true };
    });

    it('disables with the password, refetches the session and then shows "off"', async () => {
      state.client.twoFactor.disable.mockResolvedValue({ data: { status: true }, error: null });
      state.fetchSession.mockImplementation(() => {
        sessionUser.value = { ...sessionUser.value, twoFactorEnabled: false };
        return Promise.resolve();
      });

      await submitDisable('correct horse');

      await vi.waitFor(() => {
        expect(bodyQuery('[role="dialog"]')?.textContent).toContain(
          'Two-factor authentication is off.',
        );
      });
      expect(state.client.twoFactor.disable).toHaveBeenCalledWith({ password: 'correct horse' });
      expect(state.fetchSession).toHaveBeenCalledWith({ force: true });
    });

    it('keeps "on" and shows the error when the server refuses', async () => {
      state.client.twoFactor.disable.mockResolvedValue({
        data: null,
        error: { code: 'INVALID_PASSWORD', status: 400 },
      });

      await submitDisable('wrong');

      await vi.waitFor(() => {
        expect(bodyQuery('[role="dialog"] [role="alert"]')).not.toBeNull();
      });
      expect(state.client.twoFactor.disable).toHaveBeenCalledWith({ password: 'wrong' });
      expect(state.fetchSession).not.toHaveBeenCalled();
      const text = bodyQuery('[role="dialog"]')?.textContent ?? '';
      expect(text).toContain('Two-factor authentication is on.');
      expect(text).not.toContain('Two-factor authentication is off.');
    });
  });
});
