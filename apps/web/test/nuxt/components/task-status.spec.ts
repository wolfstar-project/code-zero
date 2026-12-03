import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import TaskStatus from '~~/modules/dashboard/components/task/Status.vue';

describe('TaskStatus', () => {
  it.each(['queued', 'running', 'completed', 'failed'] as const)(
    '%s is never amber',
    async (status) => {
      const wrapper = await mountSuspended(TaskStatus, { props: { status } });
      expect(wrapper.html()).not.toMatch(/accent/);
    },
  );

  it('needs-human is the amber state and says "needs you"', async () => {
    const wrapper = await mountSuspended(TaskStatus, { props: { status: 'needs-human' } });
    expect(wrapper.html()).toMatch(/bg-accent/);
    expect(wrapper.text()).toBe('needs you');
  });
});
