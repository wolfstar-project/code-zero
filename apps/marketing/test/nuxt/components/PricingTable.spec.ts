import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import PricingTable from '~~/modules/home/components/PricingTable.vue';

const mountPricing = (headingLevel: 'h1' | 'h2' = 'h2') =>
  mountSuspended(PricingTable, { props: { headingLevel } });

describe('MarketingPricingTable', () => {
  it('holds Community and the managed cloud in one bordered block', async () => {
    const wrapper = await mountPricing();
    const community = wrapper.get('article').element;
    const block = community.parentElement;

    expect(wrapper.get('aside').element.parentElement).toBe(block);
    expect(block?.classList).toContain('border');
    expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual([
      'Community',
      'Managed cloud',
    ]);
  });

  it('has one solid action, which leads to the first review', async () => {
    const actions = (await mountPricing()).findAll('.btn-primary');

    expect(actions).toHaveLength(1);
    expect(actions[0]?.text()).toBe('Run your first review');
    expect(actions[0]?.attributes('href')).toBe('https://docs.code-zero.dev/guide/installation');
  });

  it('offers Community free of charge, and no other Plan', async () => {
    const wrapper = await mountPricing();

    expect(wrapper.get('article').text()).toContain('Free');
    expect(wrapper.text()).not.toMatch(/\$|€|Team|Enterprise|Start a trial/u);
  });

  it('says the managed cloud is coming, and links to Discussions', async () => {
    const cloud = (await mountPricing()).get('aside');

    expect(cloud.text()).toContain('Coming');
    expect(cloud.text()).toContain('We host the Dashboard and the runners.');
    expect(cloud.get('a').attributes('href')).toBe(
      'https://github.com/wolfstar-project/code-zero/discussions',
    );
  });

  it('takes the page heading on the pricing page, with its parts one level below', async () => {
    const wrapper = await mountPricing('h1');

    expect(wrapper.get('h1').text()).toBe('Free to run yourself');
    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual([
      'Community',
      'Managed cloud',
    ]);
  });
});
