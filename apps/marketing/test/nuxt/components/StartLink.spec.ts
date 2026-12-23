import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import StartLink from '~~/modules/home/components/StartLink.vue';

const mount = (route: string, variant: 'primary' | 'secondary' = 'secondary') =>
  mountSuspended(StartLink, { route, props: { variant } });

describe('MarketingStartLink', () => {
  it.each([
    ['/', '/#install', 'Run your first review'],
    ['/it', '/it/#install', 'Fai la tua prima revisione'],
  ])('leads from %s to the steps of the same language', async (route, href, name) => {
    const link = (await mount(route)).get('a');

    expect(link.text()).toBe(name);
    expect(link.attributes('href')).toBe(href);
    expect(link.attributes('target')).toBeUndefined();
  });

  it('is solid only as a primary action', async () => {
    expect((await mount('/', 'primary')).find('.btn-primary').exists()).toBe(true);
    expect((await mount('/')).find('.btn-primary').exists()).toBe(false);
  });
});
