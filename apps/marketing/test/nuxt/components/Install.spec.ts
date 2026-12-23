import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import { installSteps } from '~~/config/content';
import Install from '~~/modules/home/components/Install.vue';

describe('MarketingInstall', () => {
  it('is the section that the start link leads to', async () => {
    const wrapper = await mountSuspended(Install);

    expect(wrapper.get('section').attributes('id')).toBe('install');
    expect(wrapper.get('h2').text()).toBe('Run it on your own change');
  });

  it('lists three steps in order, with one command block each', async () => {
    const items = (await mountSuspended(Install)).findAll('ol > li');

    expect(items.map((item) => item.get('h3').text())).toEqual([
      expect.stringContaining('Get Code Zero'),
      expect.stringContaining('Add your OpenAI key'),
      expect.stringContaining('Review your change'),
    ]);
    expect(items.map((item) => item.findAll('pre').length)).toEqual([1, 1, 1]);
    expect(items.map((item) => item.get('pre code').element.textContent)).toEqual(
      installSteps.map((step) => step.command),
    );
    expect(items.map((item) => item.get('button').text().replace(/\s+/gu, ' '))).toEqual(
      [1, 2, 3].map((step) => `Copy the commands of step ${step}`),
    );
  });

  it('links the key step to the other model providers', async () => {
    const link = (await mountSuspended(Install)).findAll('ol > li')[1]?.get('a');

    expect(link?.text()).toBe('Use another model provider');
    expect(link?.attributes('href')).toBe('https://docs.code-zero.dev/guide/configuration');
  });

  it('states what a review needs, reads and writes, and links to the guide', async () => {
    const wrapper = await mountSuspended(Install);

    expect(wrapper.findAll('dl dt').map((term) => term.text())).toEqual([
      'You need',
      'It reads',
      'It writes',
      'Licence',
    ]);
    expect(wrapper.findAll('dl dd').map((value) => value.text())).toEqual([
      'Git, mise, and an OpenAI key',
      'Your uncommitted changes and the list of tracked files',
      'Nothing',
      'Apache-2.0',
    ]);
    const guide = wrapper.get('a[href="https://docs.code-zero.dev/guide/installation"]');
    expect(guide.text()).toBe('Read the installation guide');
  });
});
