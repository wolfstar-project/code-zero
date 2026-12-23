import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import Claims from '~~/modules/home/components/Claims.vue';

describe('MarketingClaims', () => {
  it('puts all three answers in the page and shows only the first', async () => {
    const panels = (await mountSuspended(Claims)).findAll('[role="tabpanel"]');

    expect(panels).toHaveLength(3);
    expect(panels.map((panel) => panel.attributes('hidden') === undefined)).toEqual([
      true,
      false,
      false,
    ]);
    expect(panels.map((panel) => panel.get('[data-verdict]').text())).toEqual([
      'accepted',
      'rejected',
      'inconclusive',
    ]);
  });

  it('marks the lines that each claim cites', async () => {
    const panels = (await mountSuspended(Claims)).findAll('[role="tabpanel"]');

    expect(panels.map((panel) => panel.findAll('[data-cited]').length)).toEqual([2, 1, 0]);
  });

  it.each([
    ['ArrowDown', 0, 1],
    ['ArrowUp', 0, 2],
    ['ArrowDown', 2, 0],
    ['End', 0, 2],
    ['Home', 2, 0],
  ])('%s moves from claim %i to claim %i', async (key, from, to) => {
    const wrapper = await mountSuspended(Claims, { attachTo: document.body });
    const tabs = wrapper.findAll('[role="tab"]');
    await tabs[from]?.trigger('click');
    await tabs[from]?.trigger('keydown', { key });

    expect(tabs[to]?.attributes('aria-selected')).toBe('true');
    expect(tabs[to]?.attributes('tabindex')).toBe('0');
    expect(document.activeElement).toBe(tabs[to]?.element);
    wrapper.unmount();
  });

  it.each(['altKey', 'ctrlKey', 'metaKey'])(
    'leaves a key with %s to the browser',
    async (modifier) => {
      const wrapper = await mountSuspended(Claims);
      const [first] = wrapper.findAll('[role="tab"]');
      const event = new KeyboardEvent('keydown', {
        key: 'End',
        [modifier]: true,
        cancelable: true,
      });
      first?.element.dispatchEvent(event);
      await nextTick();

      expect(event.defaultPrevented).toBe(false);
      expect(first?.attributes('aria-selected')).toBe('true');
    },
  );
});
