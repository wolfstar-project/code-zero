import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import DevicePage from '~/pages/device.vue';

import { labelled } from '../helpers/labelled';

/** The device page approves a session for another client, so each request is pinned here. */
interface Failure {
  error?: { code?: string; status?: number; message?: string };
}

const query = ref<Record<string, string>>({});
const verify = vi.fn<(input: unknown) => Promise<Failure & { data?: { status: string } }>>();
const approve = vi.fn<(input: unknown) => Promise<Failure>>();
const deny = vi.fn<(input: unknown) => Promise<Failure>>();

mockNuxtImport('useRoute', () => () => ({ query: query.value }));
mockNuxtImport('useAuthClient', () => () => ({
  device: Object.assign(verify, { approve, deny }),
}));

function button(wrapper: VueWrapper, name: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === name);
  if (!found) throw new Error(`No button reads ${name}.`);
  return found;
}

async function toConfirmation() {
  const wrapper = await mountSuspended(DevicePage);
  await labelled(wrapper, 'Device code').setValue(' ABCD-EFGH ');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
  return wrapper;
}

describe('device page', () => {
  beforeEach(() => {
    query.value = {};
    vi.clearAllMocks();
    verify.mockResolvedValue({ data: { status: 'pending' } });
    approve.mockResolvedValue({});
    deny.mockResolvedValue({});
  });

  it('asks for the code as a one-time code, prefilled from the link', async () => {
    query.value = { user_code: 'WXYZ-1234' };

    const wrapper = await mountSuspended(DevicePage);
    const input = labelled(wrapper, 'Device code');

    expect(input.attributes()).toMatchObject({
      type: 'text',
      autocomplete: 'one-time-code',
      autocapitalize: 'characters',
    });
    expect(input.element).toHaveProperty('value', 'WXYZ-1234');
    expect(button(wrapper, 'Continue').attributes('type')).toBe('submit');
  });

  it('verifies the trimmed code and approves it only on Approve', async () => {
    const wrapper = await toConfirmation();

    expect(verify).toHaveBeenCalledWith({ query: { user_code: 'ABCD-EFGH' } });
    expect(approve).not.toHaveBeenCalled();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(approve).toHaveBeenCalledWith({ userCode: 'ABCD-EFGH' });
    expect(deny).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Device approved.');
    expect(wrapper.get('a').text()).toBe('Go to the Dashboard');
    expect(wrapper.get('a').attributes('href')).toBe('/');
  });

  it('denies the code on Deny', async () => {
    const wrapper = await toConfirmation();

    await button(wrapper, 'Deny').trigger('click');
    await flushPromises();

    expect(deny).toHaveBeenCalledWith({ userCode: 'ABCD-EFGH' });
    expect(approve).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Request denied.');
  });

  it('blocks both decisions while one is in flight', async () => {
    approve.mockReturnValue(new Promise<Failure>(() => {}));
    const wrapper = await toConfirmation();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(button(wrapper, 'Approving…').attributes('disabled')).toBeDefined();
    expect(button(wrapper, 'Denying…').attributes('disabled')).toBeDefined();
  });

  it('keeps a refused code on the entry step without the server text', async () => {
    verify.mockResolvedValue({ error: { status: 400, message: 'raw adapter failure' } });

    const wrapper = await toConfirmation();

    expect(wrapper.get('[role="alert"]').text()).toContain('This code is not valid.');
    expect(wrapper.text()).not.toContain('raw adapter failure');
    expect(wrapper.find('form').exists()).toBe(true);
  });
});
