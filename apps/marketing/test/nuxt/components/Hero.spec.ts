import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import Hero from '~~/modules/home/components/Hero.vue';
import StartLink from '~~/modules/home/components/StartLink.vue';
import { links } from '~~/modules/shared/utils/site';

const START = 'Run your first review';

describe('MarketingHero', () => {
  it('has one heading, read as two sentences', async () => {
    const headings = (await mountSuspended(Hero)).findAll('h1');

    expect(headings.map((heading) => heading.text())).toEqual(['Find the problem. Prove the fix.']);
  });

  it('has one solid action, which starts a review, and a link to the docs', async () => {
    const hero = await mountSuspended(Hero);

    expect(hero.findAll('.btn-primary').map((button) => button.text())).toEqual([START]);
    const start = hero.findAll('a').filter((link) => link.text() === START);
    expect(start.map((link) => link.attributes('href'))).toEqual([links.installation]);
    expect(hero.get('a[href="https://docs.code-zero.dev"]').text()).toBe('Read the docs');
  });

  it('sets the mode in the subtitle as code', async () => {
    const hero = await mountSuspended(Hero);

    expect(hero.get('p code').text()).toBe('observe');
    expect(hero.text()).not.toContain('`');
  });

  it('shows the claims panel', async () => {
    const hero = await mountSuspended(Hero);

    expect(hero.findAll('[role="tab"]')).toHaveLength(3);
  });
});

describe('MarketingStartLink', () => {
  it('is not solid as a secondary action', async () => {
    const link = await mountSuspended(StartLink, { props: { variant: 'secondary' } });

    expect(link.findAll('a').map((anchor) => anchor.text())).toEqual([START]);
    expect(link.get('a').attributes('href')).toBe(links.installation);
    expect(link.find('.btn-primary').exists()).toBe(false);
  });
});
