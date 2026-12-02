import { createGenerator } from 'unocss';
import { describe, expect, it } from 'vitest';

import unoConfig from '../../uno.config';

const HEIGHT_34 = /(?<!-)height:\s*calc\(var\(--spacing\) \* 8\.5\)/;
const WIDTH_34 = /(?<!-)width:\s*calc\(var\(--spacing\) \* 8\.5\)/;
const INK_BACKGROUND =
  /background-color:color-mix\(in srgb, var\(--cz-ink\) var\(--un-bg-opacity\)/;
const CANVAS_TEXT = /;color:color-mix\(in srgb, var\(--cz-canvas\) var\(--un-text-opacity\)/;

async function generate(input: string, options: { preflights: boolean } = { preflights: false }) {
  const generator = await createGenerator(unoConfig);
  return (await generator.generate(input, options)).css;
}

describe('dashboard shortcuts', () => {
  it('draws the primary button in ink on canvas', async () => {
    const css = await generate('btn-primary');
    expect(css).toMatch(INK_BACKGROUND);
    expect(css).toMatch(CANVAS_TEXT);
  });

  it('sets the label without uppercase', async () => {
    const css = await generate('label-upper');
    expect(css).not.toContain('uppercase');
    expect(css).not.toContain('letter-spacing');
  });

  it('rounds the chip', async () => {
    expect(await generate('chip')).toContain('border-radius');
  });

  it.each(['btn', 'btn-primary', 'btn-subtle', 'input-field'])(
    'sizes %s at 34 px',
    async (shortcut) => {
      expect(await generate(shortcut)).toMatch(HEIGHT_34);
    },
  );

  it('sizes the icon button at 34 px square', async () => {
    const css = await generate('btn-icon');
    expect(css).toMatch(HEIGHT_34);
    expect(css).toMatch(WIDTH_34);
  });

  it('sets body text to 13 px', async () => {
    // The theme layer carries the resolved `text-xs` size.
    expect(await generate('text-xs', { preflights: true })).toContain('0.8125rem');
  });
});
