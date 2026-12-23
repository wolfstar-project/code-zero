import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import CallToAction from '~~/modules/home/components/CallToAction.vue';

describe('MarketingCallToAction', () => {
  it('closes with one line and one action', async () => {
    const wrapper = await mountSuspended(CallToAction);
    const links = wrapper.findAll('a');

    expect(wrapper.get('h2').text()).toBe('Try it on the change you have open');
    expect(links).toHaveLength(1);
    expect(links[0]?.text()).toBe('Run your first review');
    expect(links[0]?.attributes('href')).toBe('https://docs.code-zero.dev/guide/installation');
  });
});
