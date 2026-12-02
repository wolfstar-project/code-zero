import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';

// Resolved through Nuxt's component registry, which the `@code-zero/ui/layer` extension fills with
// the `Cz` prefix. Importing the `.vue` files by path would pass even if the layer were not wired.
import {
  CzButton,
  CzDialog,
  CzField,
  CzInput,
  CzMenu,
  CzToast,
  CzToastViewport,
} from '#components';

/** Every overlay is teleported to `document.body`, so queries go through the document. */
function bodyQuery(selector: string): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(selector);
}

/** Stands in for the operating system's reduced-motion setting. */
function preferReducedMotion(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: reduce && query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) satisfies MediaQueryList,
  );
}

const MOTION = /transition|animate|starting:/;

describe('Cz controls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('renders the primary button as solid ink, and as a link when it has a target', async () => {
    const button = await mountSuspended(CzButton, {
      props: { variant: 'primary' },
      slots: { default: () => 'Queue task' },
    });

    expect(button.element.tagName).toBe('BUTTON');
    // A UnoCSS utility the component writes into its markup, read by the app's layer scan.
    expect(button.classes()).toContain('bg-ink');

    const link = await mountSuspended(CzButton, {
      props: { variant: 'primary', to: '/tasks' },
      slots: { default: () => 'Open tasks' },
    });

    expect(link.element.tagName).toBe('A');
    expect(link.attributes('href')).toBe('/tasks');
  });

  it('disables a loading button and marks it busy', async () => {
    const button = await mountSuspended(CzButton, {
      props: { loading: true },
      slots: { default: () => 'Save' },
    });

    expect(button.attributes('disabled')).toBeDefined();
    expect(button.attributes('aria-busy')).toBe('true');
  });

  it('marks the control invalid and describes it with the error text', async () => {
    const field = await mountSuspended(CzField, {
      props: { label: 'Repository', error: 'Enter owner/name.' },
      slots: { default: (control: Record<string, unknown>) => h(CzInput, control) },
    });

    const input = field.get('input');
    expect(input.attributes('aria-invalid')).toBe('true');

    const describedBy = input.attributes('aria-describedby')?.split(' ') ?? [];
    const descriptions = describedBy.map((id) => field.find(`[id="${id}"]`).text());
    expect(descriptions).toContain('Enter owner/name.');
    expect(field.get('label').attributes('for')).toBe(input.attributes('id'));
  });

  it('returns focus to the trigger when a dialog opened from the keyboard closes on Escape', async () => {
    await mountSuspended(CzDialog, {
      attachTo: document.body,
      props: { title: 'Approve task' },
      slots: {
        trigger: () => h('button', { id: 'dialog-trigger', type: 'button' }, 'Approve'),
        default: () => h('button', { type: 'button' }, 'Confirm'),
      },
    });

    const trigger = bodyQuery('#dialog-trigger');
    if (!trigger) throw new Error('The dialog trigger did not render.');
    trigger.focus();

    // A browser turns Enter on a focused button into a click; happy-dom dispatches only the key.
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    trigger.click();
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).not.toBeNull();
    });
    // The focus trap moved focus into the dialog, so the return below is a real move.
    await vi.waitFor(() => {
      expect(document.activeElement).not.toBe(trigger);
    });

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );

    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('opens a menu upward when asked', async () => {
    await mountSuspended(CzMenu, {
      attachTo: document.body,
      props: {
        side: 'top',
        items: [{ _tag: 'link', label: 'User settings', to: '/settings' }],
      },
      slots: { trigger: () => h('button', { id: 'menu-trigger', type: 'button' }, 'Account') },
    });

    const trigger = bodyQuery('#menu-trigger');
    if (!trigger) throw new Error('The menu trigger did not render.');
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    await vi.waitFor(() => {
      expect(bodyQuery('[role="menu"]')?.getAttribute('data-side')).toBe('top');
    });
  });

  it('shows two toasts in the one shared viewport', async () => {
    await mountSuspended(CzToastViewport, {
      attachTo: document.body,
      props: { label: 'Notifications' },
      slots: {
        default: () => [
          h(CzToast, { tone: 'ok', title: 'Decision recorded' }),
          h(CzToast, { tone: 'danger', title: 'Approval failed' }),
        ],
      },
    });

    await vi.waitFor(() => {
      expect(document.body.querySelectorAll('li')).toHaveLength(2);
    });
    const viewports = document.body.querySelectorAll('ol');
    expect(viewports).toHaveLength(1);
    const titles = [...(viewports[0]?.querySelectorAll('li') ?? [])].map((toast) =>
      toast.textContent?.trim(),
    );
    expect(titles).toEqual(['Decision recorded', 'Approval failed']);
  });

  it('opens a dialog with no transition and no animation under reduced motion', async () => {
    preferReducedMotion(false);
    const animated = await mountSuspended(CzDialog, {
      props: { open: true, title: 'Approve task' },
      slots: { default: () => 'Body' },
    });
    await nextTick();
    // The motion-allowed case first, so the reduced case below is a real difference.
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')?.className).toMatch(MOTION);
    });
    animated.unmount();
    vi.restoreAllMocks();
    document.body.innerHTML = '';

    preferReducedMotion(true);
    await mountSuspended(CzDialog, {
      props: { open: true, title: 'Approve task' },
      slots: { default: () => 'Body' },
    });
    await nextTick();

    await vi.waitFor(() => {
      const content = bodyQuery('[role="dialog"]');
      expect(content).not.toBeNull();
      expect(content?.className).not.toMatch(MOTION);
      expect(content?.getAttribute('style') ?? '').not.toMatch(/transition|animation/);
    });
  });
});
