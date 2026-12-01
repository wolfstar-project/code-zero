import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { CONTRAST_PAIRS, contrastRatio, readTokens } from './tokens.js';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
const NAMES_CANVAS = /canvas/;
const DARK_INK = /(:root\[data-theme=["']dark["']\]\s*\{[^}]*--cz-ink:)[^;]+;/;
const TWO_DARK_INKS = /--cz-ink has two dark values/;

describe.each(['light', 'dark'] as const)('%s scheme', (scheme) => {
  it.each(CONTRAST_PAIRS)('$fg on $bg reaches $min', ({ fg, bg, min }) => {
    const tokens = readTokens(css)[scheme];
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });

  it('keeps muted readable when the reader asks for more contrast', () => {
    const tokens = readTokens(css, { moreContrast: true })[scheme];
    expect(contrastRatio(tokens.muted, tokens.canvas)).toBeGreaterThanOrEqual(7);
  });
});

it('rejects a stylesheet that lacks a token', () => {
  expect(() => readTokens(':root{--cz-ink: oklch(0.2 0 0)}')).toThrow(NAMES_CANVAS);
});

it('rejects dark blocks that disagree', () => {
  const drifted = css.replace(DARK_INK, '$1 oklch(0.5 0 0);');
  expect(drifted).not.toBe(css);
  expect(() => readTokens(drifted)).toThrow(TWO_DARK_INKS);
});
