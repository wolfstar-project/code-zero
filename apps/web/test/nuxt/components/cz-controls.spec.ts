import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp, defineComponent, h, nextTick, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';

// Resolved through Nuxt's component registry, which the `@code-zero/ui/layer` extension fills with
// the `Cz` prefix. Importing the `.vue` files by path would pass even if the layer were not wired.
import {
  CzButton,
  CzCheckbox,
  CzDialog,
  CzField,
  CzInput,
  CzMenu,
  CzSelect,
  CzSwitch,
  CzTabs,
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
    // The app's shortcut for the one solid ink action, so both apps render it at their density.
    expect(button.classes()).toContain('btn-primary');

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

    const link = await mountSuspended(CzButton, {
      props: { loading: true, to: '/tasks' },
      slots: { default: () => 'Open tasks' },
    });

    // A link cannot be disabled, so a loading link has no target to navigate to.
    expect(link.element.tagName).toBe('A');
    expect(link.attributes('href')).toBeUndefined();
    expect(link.attributes('aria-disabled')).toBe('true');
    expect(link.attributes('aria-busy')).toBe('true');
  });

  it('disables a button without marking it busy, and shows a not-allowed cursor', async () => {
    const disabled = await mountSuspended(CzButton, {
      props: { disabled: true },
      slots: { default: () => 'Approve' },
    });

    expect(disabled.attributes('disabled')).toBeDefined();
    expect(disabled.attributes('aria-busy')).toBeUndefined();
    expect(disabled.classes().join(' ')).toMatch(/cursor-not-allowed/);
    expect(disabled.classes().join(' ')).not.toMatch(/cursor-wait/);

    // A loading button waits instead, so the two cursors tell the states apart.
    const loading = await mountSuspended(CzButton, {
      props: { loading: true },
      slots: { default: () => 'Approve' },
    });
    expect(loading.classes().join(' ')).toMatch(/cursor-wait/);
    expect(loading.classes().join(' ')).not.toMatch(/cursor-not-allowed/);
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

  it('labels a checkbox beside it and describes it with the error text', async () => {
    const field = await mountSuspended(CzField, {
      props: {
        label: 'I accept the terms',
        error: 'Accept the terms to continue.',
        layout: 'inline',
      },
      slots: { default: (control: Record<string, unknown>) => h(CzCheckbox, control) },
    });

    const checkbox = field.get('[role="checkbox"]');
    expect(checkbox.attributes('aria-invalid')).toBe('true');
    const describedBy = checkbox.attributes('aria-describedby')?.split(' ') ?? [];
    const descriptions = describedBy.map((id) => field.find(`[id="${id}"]`).text());
    expect(descriptions).toEqual(['Accept the terms to continue.']);

    // The control comes first, so the label reads as the checkbox's caption.
    const label = field.get('label');
    expect(label.attributes('for')).toBe(checkbox.attributes('id'));
    expect(
      checkbox.element.compareDocumentPosition(label.element) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('labels a switch beside it with no description while it is valid', async () => {
    const field = await mountSuspended(CzField, {
      props: { label: 'Fix findings on their own', layout: 'inline' },
      slots: { default: (control: Record<string, unknown>) => h(CzSwitch, control) },
    });

    const control = field.get('[role="switch"]');
    expect(field.get('label').attributes('for')).toBe(control.attributes('id'));
    expect(control.attributes('aria-invalid')).toBeUndefined();
    expect(control.attributes('aria-describedby')).toBeUndefined();
  });

  it('puts a class given to a select on its trigger', async () => {
    const select = await mountSuspended(CzSelect, {
      props: { options: [{ value: 'docker', label: 'docker' }], modelValue: 'docker' },
      attrs: { class: 'font-mono' },
    });

    expect(select.get('[role="combobox"]').classes()).toContain('font-mono');
  });

  it('names the chosen option in the server HTML, before any option is registered', async () => {
    const html = await renderToString(
      createSSRApp({
        render: () =>
          h(CzSelect, { options: [{ value: 'en', label: 'English' }], modelValue: 'en' }),
      }),
    );
    const template = document.createElement('template');
    template.innerHTML = html;
    const value = [...template.content.querySelectorAll('span')].find(
      (span) => span.textContent === 'English',
    );

    expect(value).toBeDefined();
    expect(value?.className).not.toContain('text-muted');
  });

  it('returns focus to the trigger when a dialog opened by its trigger closes on Escape', async () => {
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

  it('returns focus to the opener when a dialog opened through v-model closes on Escape', async () => {
    const Host = defineComponent({
      setup() {
        const open = ref(false);
        return () => [
          h(
            'button',
            { id: 'opener', type: 'button', onClick: () => (open.value = true) },
            'Approve',
          ),
          h(CzDialog, {
            open: open.value,
            'onUpdate:open': (value: boolean) => (open.value = value),
            title: 'Approve task',
          }),
        ];
      },
    });
    await mountSuspended(Host, { attachTo: document.body });

    const opener = bodyQuery('#opener');
    if (!opener) throw new Error('The opener did not render.');
    opener.focus();
    opener.click();
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).not.toBeNull();
    });
    await vi.waitFor(() => {
      expect(document.activeElement).not.toBe(opener);
    });

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );

    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).toBeNull();
    });
    expect(document.activeElement).toBe(opener);
  });

  it('returns focus to the menu trigger when a dialog opened from a menu action closes', async () => {
    const Host = defineComponent({
      setup() {
        const open = ref(false);
        return () => [
          h(
            CzMenu,
            {
              items: [
                { _tag: 'action', label: 'Cancel task', onSelect: () => (open.value = true) },
              ],
            },
            { trigger: () => h('button', { id: 'menu-trigger', type: 'button' }, 'Task') },
          ),
          h(CzDialog, {
            open: open.value,
            'onUpdate:open': (value: boolean) => (open.value = value),
            title: 'Cancel task',
          }),
        ];
      },
    });
    await mountSuspended(Host, { attachTo: document.body });

    const trigger = bodyQuery('#menu-trigger');
    if (!trigger) throw new Error('The menu trigger did not render.');
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const item = await vi.waitFor(() => {
      const found = bodyQuery('[role="menuitem"]');
      if (!found) throw new Error('The menu did not open.');
      return found;
    });
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).not.toBeNull();
      expect(bodyQuery('[role="menu"]')).toBeNull();
    });
    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
    });

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );

    await vi.waitFor(() => {
      expect(bodyQuery('[role="dialog"]')).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('shows a danger menu item in the danger colour only', async () => {
    await mountSuspended(CzMenu, {
      attachTo: document.body,
      props: {
        items: [
          { _tag: 'action', label: 'Retry task', onSelect: () => {} },
          { _tag: 'action', label: 'Reject task', danger: true, onSelect: () => {} },
        ],
      },
      slots: { trigger: () => h('button', { id: 'menu-trigger', type: 'button' }, 'Task') },
    });

    const trigger = bodyQuery('#menu-trigger');
    trigger?.focus();
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const [plain, danger] = await vi.waitFor(() => {
      const items = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      if (items.length !== 2) throw new Error('The menu did not open.');
      return items;
    });

    expect(danger?.classList.contains('text-danger')).toBe(true);
    expect(danger?.classList.contains('text-ink')).toBe(false);
    // The ordinary item keeps the ink colour, so the difference above is the danger flag.
    expect(plain?.classList.contains('text-ink')).toBe(true);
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

  it('activates the first tab when no tab is bound', async () => {
    const tabs = await mountSuspended(CzTabs, {
      props: {
        tabs: [
          { value: 'general', label: 'General' },
          { value: 'members', label: 'Members' },
        ],
      },
    });

    const active = tabs.findAll('[role="tab"]').map((tab) => tab.attributes('data-state'));
    expect(active).toEqual(['active', 'inactive']);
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

  it('opens a menu with no transition and no animation under reduced motion', async () => {
    async function openMenu(): Promise<{ menu: HTMLElement; unmount: () => void }> {
      const wrapper = await mountSuspended(CzMenu, {
        attachTo: document.body,
        props: { items: [{ _tag: 'link', label: 'User settings', to: '/settings' }] },
        slots: { trigger: () => h('button', { id: 'menu-trigger', type: 'button' }, 'Account') },
      });
      const trigger = bodyQuery('#menu-trigger');
      trigger?.focus();
      trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const menu = await vi.waitFor(() => {
        const found = bodyQuery('[role="menu"]');
        if (!found) throw new Error('The menu did not open.');
        return found;
      });
      return { menu, unmount: () => wrapper.unmount() };
    }

    // The motion-allowed case first, so the reduced case below is a real difference.
    preferReducedMotion(false);
    const animated = await openMenu();
    expect(animated.menu.className).toMatch(MOTION);
    animated.unmount();
    vi.restoreAllMocks();
    document.body.innerHTML = '';

    preferReducedMotion(true);
    const { menu } = await openMenu();
    expect(menu.className).not.toMatch(MOTION);
    expect(menu.getAttribute('style') ?? '').not.toMatch(/transition|animation/);
  });
});
