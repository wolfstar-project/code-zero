import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import AppLiveIndicator from '~~/modules/shared/components/app/LiveIndicator.vue';

describe('AppLiveIndicator', () => {
  it('says Live while the stream carries updates', async () => {
    const wrapper = await mountSuspended(AppLiveIndicator, { props: { state: 'live' } });

    expect(wrapper.text()).toContain('Live');
    expect(wrapper.get('[role="status"]').attributes('aria-label')).toBe('Live updates connected');
  });

  it('says Stale once the stream dropped', async () => {
    const wrapper = await mountSuspended(AppLiveIndicator, { props: { state: 'stale' } });

    expect(wrapper.text()).toContain('Stale');
    expect(wrapper.text()).not.toContain('Live');
  });

  it('shows no label before the first message, so a page load never flashes Stale', async () => {
    const wrapper = await mountSuspended(AppLiveIndicator, { props: { state: 'connecting' } });

    expect(wrapper.text()).toBe('');
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });
});
