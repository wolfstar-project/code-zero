import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import Faq from '~~/modules/home/components/Faq.vue';

describe('MarketingFaq', () => {
  it('asks the five questions, all closed', async () => {
    const wrapper = await mountSuspended(Faq);

    expect(wrapper.findAll('summary').map((summary) => summary.text())).toEqual([
      'Can it change my repository?',
      'Do I need a model key?',
      'Where does my code go?',
      'Can it review pull requests?',
      'Is there an npm package?',
    ]);
    expect(wrapper.findAll('details[open]')).toEqual([]);
  });

  it('sets inline code as code, never as a backtick', async () => {
    const wrapper = await mountSuspended(Faq);

    expect(wrapper.findAll('details code').map((code) => code.text())).toEqual([
      'observe',
      'suggest',
      'code-zero',
    ]);
    expect(wrapper.text()).not.toContain('`');
  });

  it('anchors the section so a link can reach it', async () => {
    const wrapper = await mountSuspended(Faq);

    expect(wrapper.get('section').attributes('id')).toBe('faq');
  });
});
