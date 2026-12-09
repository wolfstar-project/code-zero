import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import InboxStrip from '~~/modules/dashboard/components/inbox/Strip.vue';

import { legacyTask, minutesAgo, pullRequestTask, resultOf } from '../fixtures/inbox-tasks';

const NEWER = pullRequestTask('cz_newer_0002', 'acme/web', 1290, 'Move checkout to server', {
  updatedAt: minutesAgo(5),
  result: resultOf('Lint failed on the fix.', 2, 1),
});
const OLDEST = pullRequestTask('cz_oldest_0001', 'acme/api', 482, 'Refresh tokens on resume', {
  updatedAt: minutesAgo(18),
  result: resultOf('Fix ready.', 3, 0),
});
const MIDDLE = pullRequestTask('cz_middle_0003', 'acme/billing', 77, 'Round invoice totals', {
  updatedAt: minutesAgo(11),
});

describe('InboxStrip', () => {
  it('lists the waiting Tasks oldest first, with what the reader needs to pick one', async () => {
    const wrapper = await mountSuspended(InboxStrip, {
      props: { tasks: [NEWER, MIDDLE, OLDEST, legacyTask('cz_done_0009', 'acme/docs')] },
    });

    const rows = wrapper.findAll('li');
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.get('span').text())).toEqual([
      'cz_oldest_0001',
      'cz_middle_0003',
      'cz_newer_0002',
    ]);
    const first = rows[0]?.text() ?? '';
    expect(first).toContain('acme/api');
    expect(first).toContain('#482');
    expect(first).toContain('Refresh tokens on resume');
    expect(first).toContain('Fix ready.');
    expect(first).toContain('3 pass');
    expect(first).toContain('18 min');
    expect(rows[2]?.text()).toContain('2 pass');
    expect(rows[2]?.text()).toContain('1 fail');
  });

  it('counts the waiting Tasks', async () => {
    const wrapper = await mountSuspended(InboxStrip, { props: { tasks: [NEWER, OLDEST] } });

    expect(wrapper.text()).toContain('needs you');
    expect(wrapper.text()).toContain('2 Tasks');
  });

  it('asks for a review of the Task whose button the reader presses', async () => {
    const wrapper = await mountSuspended(InboxStrip, { props: { tasks: [NEWER, OLDEST] } });

    await wrapper.findAll('button')[1]?.trigger('click');

    expect(wrapper.emitted('review')).toEqual([['cz_newer_0002']]);
  });

  it('says in one line that nothing needs the Member', async () => {
    const wrapper = await mountSuspended(InboxStrip, {
      props: { tasks: [legacyTask('cz_done_0009', 'acme/docs')] },
    });

    expect(wrapper.findAll('li')).toHaveLength(1);
    expect(wrapper.text()).toContain('Nothing needs you');
    expect(wrapper.find('button').exists()).toBe(false);
  });
});
