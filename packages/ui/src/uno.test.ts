import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createGenerator } from 'unocss';
import { describe, expect, it } from 'vitest';

import { baseShortcuts, defineCodeZeroUno } from './uno.js';

const HEIGHT_11 = /height:\s*calc\(var\(--spacing\) \* 11\)|height:\s*2\.75rem/;
const HEIGHT_34 = /(?<!-)height:\s*calc\(var\(--spacing\) \* 8\.5\)/;
const WIDTH_34 = /(?<!-)width:\s*calc\(var\(--spacing\) \* 8\.5\)/;

describe('defineCodeZeroUno', () => {
  it('resolves brand colours through the CSS custom properties', async () => {
    const generator = await createGenerator(defineCodeZeroUno({ checkers: false }));
    const { css } = await generator.generate('bg-panel text-accent', { preflights: false });
    expect(css).toContain('var(--cz-panel)');
    expect(css).toContain('var(--cz-accent)');
  });

  it('lets an app define its own density on top of the shared shortcuts', async () => {
    const generator = await createGenerator(
      defineCodeZeroUno({ checkers: false, shortcuts: [['btn', 'h-11 border px-5']] }),
    );
    const { css } = await generator.generate('btn-subtle', { preflights: false });
    expect(css).toMatch(HEIGHT_11);
    expect(css).toContain('var(--cz-raised)');
  });

  it('merges extra text steps without dropping the base ones', () => {
    const config = defineCodeZeroUno({ checkers: false, text: { display: { fontSize: '4rem' } } });
    expect(config.theme?.text).toMatchObject({
      '3xs': { fontSize: '0.625rem' },
      display: { fontSize: '4rem' },
    });
  });

  it('leaves the dev-time checkers out when asked', () => {
    expect(defineCodeZeroUno({ checkers: false }).presets).toHaveLength(1);
    expect(defineCodeZeroUno({ checkers: true }).presets).toHaveLength(3);
  });

  it('keeps every shared shortcut name unique', () => {
    const names = baseShortcuts.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('Instrument colours', () => {
  it('resolves ok, line-strong and on-accent to their custom properties', async () => {
    const generator = await createGenerator(defineCodeZeroUno({ checkers: false }));
    const { css } = await generator.generate(
      'text-ok bg-line-strong text-on-accent text-accent-ink',
      {
        preflights: false,
      },
    );
    expect(css).toContain('var(--cz-ok)');
    expect(css).toContain('var(--cz-line-strong)');
    expect(css).toContain('var(--cz-on-accent)');
    expect(css).toContain('var(--cz-accent-ink)');
  });

  it('no longer defines a warning colour', async () => {
    const generator = await createGenerator(defineCodeZeroUno({ checkers: false }));
    const { css } = await generator.generate('text-warning', { preflights: false });
    expect(css).toBe('');
  });

  it('no longer ships the accent button', async () => {
    const generator = await createGenerator(defineCodeZeroUno({ checkers: false }));
    const { css } = await generator.generate('btn-accent', { preflights: false });
    expect(css).toBe('');
  });

  it('rounds shared controls to the 6 px radius', async () => {
    const generator = await createGenerator(
      defineCodeZeroUno({ checkers: false, shortcuts: [['btn', 'h-9 border']] }),
    );
    const { css } = await generator.generate('btn-subtle btn-icon input-field panel', {
      preflights: false,
    });
    expect(css.match(/border-radius/g)?.length).toBeGreaterThanOrEqual(4);
    expect(css).toContain('var(--cz-line-strong)');
  });
});

const INK_BACKGROUND =
  /background-color:color-mix\(in srgb, var\(--cz-ink\) var\(--un-bg-opacity\)/;
const CANVAS_TEXT = /;color:color-mix\(in srgb, var\(--cz-canvas\) var\(--un-text-opacity\)/;

async function generateApp(app: 'web' | 'marketing', input: string): Promise<string> {
  const url = new URL(`../../../apps/${app}/uno.config.ts`, import.meta.url);
  const config: { default: Parameters<typeof createGenerator>[0] } = await import(
    /* @vite-ignore */ url.href
  );
  const generator = await createGenerator(config.default);
  return (await generator.generate(input, { preflights: false })).css;
}

/** Like `generateApp`, with the theme layer, so the resolved theme values show. */
async function generateAppWithTheme(app: 'web' | 'marketing', input: string): Promise<string> {
  const url = new URL(`../../../apps/${app}/uno.config.ts`, import.meta.url);
  const config: { default: Parameters<typeof createGenerator>[0] } = await import(
    /* @vite-ignore */ url.href
  );
  const generator = await createGenerator(config.default);
  return (await generator.generate(input)).css;
}

describe('app shortcuts', () => {
  it('draws the dashboard primary button in ink on canvas', async () => {
    const css = await generateApp('web', 'btn-primary');
    expect(css).toMatch(INK_BACKGROUND);
    expect(css).toMatch(CANVAS_TEXT);
  });

  it('sets the dashboard label without uppercase', async () => {
    const css = await generateApp('web', 'label-upper');
    expect(css).not.toContain('uppercase');
    expect(css).not.toContain('letter-spacing');
  });

  it('rounds the dashboard chip', async () => {
    expect(await generateApp('web', 'chip')).toContain('border-radius');
  });

  it.each(['btn', 'btn-primary', 'btn-subtle', 'input-field'])(
    'sizes the dashboard %s at 34 px',
    async (shortcut) => {
      expect(await generateApp('web', shortcut)).toMatch(HEIGHT_34);
    },
  );

  it('sizes the dashboard icon button at 34 px square', async () => {
    const css = await generateApp('web', 'btn-icon');
    expect(css).toMatch(HEIGHT_34);
    expect(css).toMatch(WIDTH_34);
  });

  it('sets the dashboard body text to 13 px', async () => {
    expect(await generateAppWithTheme('web', 'text-xs')).toContain('0.8125rem');
  });
});

describe('component layer scan', () => {
  it('scans the layer templates so classes used inside a shared component are generated', () => {
    const config = defineCodeZeroUno({ checkers: false });
    const expected = fileURLToPath(new URL('../layer/**/*.vue', import.meta.url));
    expect(config.content?.filesystem).toEqual([expected]);
    expect(existsSync(dirname(expected.replace('/**/*.vue', '/nuxt.config.ts')))).toBe(true);
  });
});
