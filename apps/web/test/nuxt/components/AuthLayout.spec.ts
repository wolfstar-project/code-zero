import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import AuthLayout from '~/layouts/auth.vue';

/** A signed-out person has no account menu, so the sign-in layout carries language and theme. */
async function press(element: Element): Promise<void> {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await flushPromises();
}

function options(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
}

describe('auth layout', () => {
  it('lets a signed-out person change the language', async () => {
    const wrapper = await mountSuspended(AuthLayout, { attachTo: document.body });
    const language = wrapper.get('[role="combobox"][aria-label="Language"]');
    expect(language.text()).toContain('English');

    await press(language.element);
    expect(options().map((option) => option.textContent.trim())).toEqual(['English', 'Italiano']);
    await press(options()[1]!);

    await vi.waitFor(() => {
      expect(wrapper.find('[role="combobox"][aria-label="Lingua"]').exists()).toBe(true);
    });

    // The Nuxt app is shared across the specs in this file, so restore the default locale.
    await press(wrapper.get('[role="combobox"]').element);
    await press(options()[0]!);
    await vi.waitFor(() => {
      expect(wrapper.find('[role="combobox"][aria-label="Language"]').exists()).toBe(true);
    });
    wrapper.unmount();
  });

  it('lets a signed-out person change the theme', async () => {
    const wrapper = await mountSuspended(AuthLayout);

    // The control renders on the client only, after the mount.
    const toggle = await vi.waitFor(() => wrapper.get('button[aria-label="Switch to dark mode"]'));
    await toggle.trigger('click');

    expect(useColorMode().preference).toBe('dark');
    useColorMode().preference = 'system';
  });
});
