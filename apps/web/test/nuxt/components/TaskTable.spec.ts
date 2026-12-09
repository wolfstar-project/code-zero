import type { DashboardTask } from '@code-zero/api';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import TaskTable from '~~/modules/dashboard/components/task/Table.vue';

import { legacyTask, minutesAgo, pullRequestTask, resultOf } from '../fixtures/inbox-tasks';

const CHECKOUT = pullRequestTask('cz_alpha_0001', 'acme/checkout', 482, 'Refresh tokens', {
  status: 'running',
  updatedAt: minutesAgo(4),
  result: resultOf('Working.', 2, 1),
});
const BILLING = pullRequestTask('cz_beta_0002', 'acme/billing', 77, 'Round invoice totals', {
  status: 'needs-human',
  updatedAt: minutesAgo(30),
});
const LEGACY = legacyTask('cz_old_0003', 'acme/docs');
const TASKS: DashboardTask[] = [CHECKOUT, BILLING, LEGACY];

function mountTable(tasks: DashboardTask[] = TASKS) {
  return mountSuspended(TaskTable, { props: { tasks, label: 'All Tasks' } });
}

function repositories(wrapper: Awaited<ReturnType<typeof mountTable>>): string[] {
  return wrapper.findAll('tbody tr td:nth-child(2)').map((cell) => cell.text());
}

describe('TaskTable', () => {
  it('shows each Task with its pull request, Mode, state, Findings, Checks and age', async () => {
    const wrapper = await mountTable();

    expect(wrapper.get('table').attributes('aria-label')).toBe('All Tasks');
    const cells = wrapper
      .findAll('tbody tr')[0]
      ?.findAll('td')
      .map((cell) => cell.text());
    expect(cells).toEqual([
      'cz_alpha_0001',
      'acme/checkout',
      '#482 Refresh tokens',
      'suggest',
      'running',
      '1',
      '2 pass · 1 fail',
      '4 min',
    ]);
  });

  it('labels a waiting Task needs you', async () => {
    const wrapper = await mountTable();

    expect(wrapper.findAll('tbody tr')[1]?.text()).toContain('needs you');
  });

  it('leaves the pull request and Mode of a legacy Task empty, without a dash', async () => {
    const wrapper = await mountTable();

    const cells = wrapper
      .findAll('tbody tr')[2]
      ?.findAll('td')
      .map((cell) => cell.text());
    expect(cells?.slice(2, 4)).toEqual(['', '']);
    expect(wrapper.findAll('tbody tr')[2]?.text()).not.toContain('—');
  });

  it('narrows the rows by id and by repository', async () => {
    const wrapper = await mountTable();
    const filter = wrapper.get('input[type="search"], input');

    await filter.setValue('billing');
    await vi.waitFor(() => {
      expect(repositories(wrapper)).toEqual(['acme/billing']);
    });

    await filter.setValue('cz_old');
    await vi.waitFor(() => {
      expect(repositories(wrapper)).toEqual(['acme/docs']);
    });
  });

  it('says so when the filter matches nothing', async () => {
    const wrapper = await mountTable();

    await wrapper.get('input').setValue('nothing-matches-this');

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('No rows match this filter.');
    });
  });

  it('selects the Task the reader clicks', async () => {
    const wrapper = await mountTable();

    await wrapper.findAll('tbody tr')[1]?.trigger('click');

    expect(wrapper.emitted('update:selected')).toEqual([['cz_beta_0002']]);
  });

  it('exposes the ids in display order, which is what keyboard selection walks', async () => {
    const wrapper = await mountTable();

    expect(wrapper.vm.orderedIds).toEqual(['cz_alpha_0001', 'cz_beta_0002', 'cz_old_0003']);

    await wrapper.get('input').setValue('acme/b');
    await vi.waitFor(() => {
      expect(wrapper.vm.orderedIds).toEqual(['cz_beta_0002']);
    });
  });

  it('puts the state label, the repository and the age on one line for a phone', async () => {
    const wrapper = await mountTable([CHECKOUT]);

    const line = wrapper.get('ul li');
    expect(line.text()).toContain('running');
    expect(line.text()).toContain('acme/checkout');
    expect(line.text()).toContain('4 min');
  });
});
