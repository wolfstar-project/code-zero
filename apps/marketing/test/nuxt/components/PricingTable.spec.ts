import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import PricingTable from '~~/modules/home/components/PricingTable.vue';

describe('MarketingPricingTable', () => {
  it('offers Community as the only Plan, free of charge', async () => {
    const wrapper = await mountSuspended(PricingTable);

    expect(wrapper.findAll('article h3').map((heading) => heading.text())).toEqual(['Community']);
    expect(wrapper.get('article').text()).toContain('Free');
    expect(wrapper.text()).not.toMatch(/\$|Team|Enterprise|Start a trial/u);
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false);
  });

  it('sends the Community call to action to the installation guide', async () => {
    const wrapper = await mountSuspended(PricingTable);

    expect(wrapper.get('article a').attributes('href')).toBe(
      'https://docs.code-zero.dev/guide/installation',
    );
  });

  it('presents the managed cloud as coming, with a link to Discussions', async () => {
    const wrapper = await mountSuspended(PricingTable);
    const cloud = wrapper.get('aside');

    expect(cloud.text()).toContain('Managed cloud');
    expect(cloud.text()).toContain('Coming');
    expect(cloud.get('a').attributes('href')).toBe(
      'https://github.com/wolfstar-project/code-zero/discussions',
    );
  });
});
