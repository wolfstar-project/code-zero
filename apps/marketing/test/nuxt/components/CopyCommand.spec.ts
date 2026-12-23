import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CopyCommand from '~~/modules/home/components/CopyCommand.vue';

const COMMAND = 'cp -n .env.example .env\n# then set the key in .env';

const stubClipboard = (clipboard: { writeText: (text: string) => Promise<void> } | undefined) =>
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue(clipboard as Clipboard);

const mount = async () => {
  const wrapper = await mountSuspended(CopyCommand, {
    props: { command: COMMAND, step: 1 },
    attachTo: document.body,
  });
  vi.useFakeTimers();
  return wrapper;
};

const click = async (wrapper: Awaited<ReturnType<typeof mount>>) => {
  await wrapper.get('button').trigger('click');
  await vi.advanceTimersByTimeAsync(0);
};

const word = (wrapper: Awaited<ReturnType<typeof mount>>) =>
  wrapper.get('button [data-word]').text();

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

describe('MarketingCopyCommand', () => {
  it('names the step in the button and in the box, which the keyboard can reach', async () => {
    const wrapper = await mount();

    expect(wrapper.get('button').text().replace(/\s+/gu, ' ')).toBe('Copy the commands of step 1');
    expect(wrapper.get('pre').attributes('tabindex')).toBe('0');
    expect(wrapper.get('pre').attributes('aria-label')).toBe('Commands of step 1');
    expect(wrapper.get('pre code').element.textContent).toBe(COMMAND);
  });

  it('copies the command with its line breaks, then says so for 1600 ms', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    stubClipboard({ writeText });
    const wrapper = await mount();
    expect(wrapper.get('[role="status"]').text()).toBe('');

    await click(wrapper);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(COMMAND);
    expect(word(wrapper)).toBe('Copied');
    expect(wrapper.get('[role="status"]').text()).toBe('Copied');
    await vi.advanceTimersByTimeAsync(1599);
    expect(word(wrapper)).toBe('Copied');
    await vi.advanceTimersByTimeAsync(1);
    expect(word(wrapper)).toBe('Copy');
    expect(wrapper.get('[role="status"]').text()).toBe('');
  });

  it('starts the 1600 ms again on a second click', async () => {
    stubClipboard({ writeText: async () => {} });
    const wrapper = await mount();

    await click(wrapper);
    await vi.advanceTimersByTimeAsync(1000);
    await click(wrapper);
    await vi.advanceTimersByTimeAsync(1599);
    expect(word(wrapper)).toBe('Copied');
    await vi.advanceTimersByTimeAsync(1);
    expect(word(wrapper)).toBe('Copy');
  });

  it.each([
    ['the write is refused', { writeText: () => Promise.reject(new Error('denied')) }],
    ['there is no clipboard', undefined],
  ])('selects the command when %s', async (_case, clipboard) => {
    stubClipboard(clipboard);
    const wrapper = await mount();

    await click(wrapper);

    expect(word(wrapper)).toBe('Select and copy');
    expect(wrapper.get('[role="status"]').text()).toBe('Select and copy');
    expect(window.getSelection()?.toString()).toBe(COMMAND);
  });

  it('starts nothing when the clipboard answers after it is gone', async () => {
    let answer = () => {};
    stubClipboard({
      writeText: () =>
        new Promise<void>((done) => {
          answer = done;
        }),
    });
    const wrapper = await mount();
    const before = vi.getTimerCount();

    await click(wrapper);
    wrapper.unmount();
    answer();
    await vi.advanceTimersByTimeAsync(0);

    expect(vi.getTimerCount()).toBe(before);
  });

  it('leaves no timer when it goes away', async () => {
    stubClipboard({ writeText: async () => {} });
    const wrapper = await mount();
    const before = vi.getTimerCount();

    await click(wrapper);
    expect(vi.getTimerCount()).toBe(before + 1);
    wrapper.unmount();

    expect(vi.getTimerCount()).toBe(before);
  });
});
