import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { CONTRAST_PAIRS, contrastRatio, readTokens } from './tokens.js';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
const NAMES_CANVAS = /canvas/;
const DARK_INK = /(:root\[data-theme=["']dark["']\]\s*\{[^}]*--cz-ink:)[^;]+;/;
const TWO_DARK_INKS = /--cz-ink has two dark values/;
const OS_DARK_MUTED =
  /(@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{[^}]*?)\s*--cz-muted:[^;]+;/;
const OS_DARK_MORE_CONTRAST =
  /@media \(prefers-contrast: more\) and \(prefers-color-scheme: dark\) \{[^}]*\}\s*\}/;
const LACKS_MUTED = /--cz-muted/;
const LACKS_LINE = /--cz-line/;

describe.each(['light', 'dark'] as const)('%s scheme', (scheme) => {
  it.each(CONTRAST_PAIRS)('$fg on $bg reaches $min', ({ fg, bg, min }) => {
    const tokens = readTokens(css)[scheme];
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });

  it.each(['canvas', 'panel', 'raised'] as const)(
    'keeps muted readable on %s when the reader asks for more contrast',
    (surface) => {
      const tokens = readTokens(css, { moreContrast: true })[scheme];
      expect(contrastRatio(tokens.muted, tokens[surface])).toBeGreaterThanOrEqual(7);
    },
  );
});

it('rejects a stylesheet that lacks a token', () => {
  expect(() => readTokens(':root{--cz-ink: oklch(0.2 0 0)}')).toThrow(NAMES_CANVAS);
});

it('rejects dark blocks that disagree', () => {
  const drifted = css.replace(DARK_INK, '$1 oklch(0.5 0 0);');
  expect(drifted).not.toBe(css);
  expect(() => readTokens(drifted)).toThrow(TWO_DARK_INKS);
});

it.each([
  {
    change: 'muted left out of the OS dark block',
    pattern: OS_DARK_MUTED,
    replacement: '$1',
    error: LACKS_MUTED,
  },
  {
    change: 'the OS dark more-contrast block removed',
    pattern: OS_DARK_MORE_CONTRAST,
    replacement: '',
    error: LACKS_LINE,
  },
])('rejects a stylesheet with $change', ({ pattern, replacement, error }) => {
  const incomplete = css.replace(pattern, replacement);
  expect(incomplete).not.toBe(css);
  expect(() => readTokens(incomplete)).toThrow(error);
});
