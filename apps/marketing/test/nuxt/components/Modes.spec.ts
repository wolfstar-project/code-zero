import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import Modes from '~~/modules/home/components/Modes.vue';

describe('MarketingModes', () => {
  it('is the section that the header links to', async () => {
    const wrapper = await mountSuspended(Modes);

    expect(wrapper.get('section').attributes('id')).toBe('modes');
    expect(wrapper.get('h2').text()).toBe('You choose how far it goes');
  });

  it('compares the Modes in a table with one row header for each row', async () => {
    const rows = (await mountSuspended(Modes)).get('table').findAll('tbody tr');

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.element.firstElementChild?.matches('th[scope="row"]')).toBe(true);
    }
    expect(rows.map((row) => row.findAll('th code').map((code) => code.text()))).toEqual([
      ['observe', 'suggest'],
      ['fix'],
      ['autonomous'],
    ]);
  });

  it('hides the phone column label from a screen reader, which has the column header', async () => {
    const wrapper = await mountSuspended(Modes);

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Mode',
      'Writes files',
      'What it does',
    ]);
    expect(wrapper.findAll('tbody [aria-hidden="true"]').map((label) => label.text())).toEqual([
      'Writes files',
      'Writes files',
      'Writes files',
    ]);
  });

  it('sets the Mode names inside the descriptions as code', async () => {
    const wrapper = await mountSuspended(Modes);

    expect(wrapper.findAll('tbody td code').map((code) => code.text())).toEqual(['observe', 'fix']);
    expect(wrapper.text()).not.toContain('`');
  });

  it('links to the safety guide', async () => {
    const link = (await mountSuspended(Modes)).get('a');

    expect(link.text()).toBe('Read every condition in the safety guide');
    expect(link.attributes('href')).toBe('https://docs.code-zero.dev/guide/safety');
  });
});
