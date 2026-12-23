import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import Channels from '~~/modules/contact/components/Channels.vue';

describe('ContactChannels', () => {
  it('routes visitors to Discussions, Issues and the security policy', async () => {
    const wrapper = await mountSuspended(Channels);

    expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual([
      'https://github.com/wolfstar-project/code-zero/discussions',
      'https://github.com/wolfstar-project/code-zero/issues',
      'https://github.com/wolfstar-project/code-zero/blob/main/SECURITY.md',
    ]);
  });
});
