import { flushPromises, type VueWrapper } from '@vue/test-utils';

/** The control a `<label for>` with this text points at: what a person reads is what is found. */
export function labelled(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('label').find((candidate) => candidate.text() === label);
  if (!found) throw new Error(`No label reads ${label}.`);
  return wrapper.find(`[id="${found.attributes('for')}"]`);
}

/** Picks an option of a select by the keyboard. The options render in `document.body`. */
export async function choose(wrapper: VueWrapper, label: string, option: string): Promise<void> {
  const trigger = labelled(wrapper, label).element;
  if (trigger instanceof HTMLElement) trigger.focus();
  await press(trigger);
  const found = [...document.body.querySelectorAll('[role="option"]')].find(
    (element) => element.textContent.trim() === option,
  );
  if (!found) throw new Error(`No option reads ${option}.`);
  await press(found);
}

async function press(element: Element): Promise<void> {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await flushPromises();
}
