import { expect, test } from '@playwright/test';

const OKLCH = /^oklch\(\s*([\d.]+)(%?)/;
const RGB = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/;

/** One sRGB channel (0..255) as linear light (0..1). */
function linearChannel(channel: string | undefined): number {
  const c = Number(channel) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Lightness 0..1 from a computed colour: oklch() directly, rgb()/color(srgb) via relative luminance. */
function lightnessOf(color: string): number {
  const oklch = OKLCH.exec(color);
  if (oklch) {
    const value = Number(oklch[1]);
    return oklch[2] ? value / 100 : value;
  }
  const rgb = RGB.exec(color);
  if (rgb) {
    const luminance =
      0.2126 * linearChannel(rgb[1]) +
      0.7152 * linearChannel(rgb[2]) +
      0.0722 * linearChannel(rgb[3]);
    return Math.cbrt(luminance);
  }
  return Number.NaN;
}

for (const javaScriptEnabled of [true, false]) {
  for (const scheme of ['light', 'dark'] as const) {
    const label = javaScriptEnabled ? 'after hydration' : 'in the served HTML';
    test(`first paint follows a ${scheme} device ${label}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme, javaScriptEnabled });
      const page = await context.newPage();
      await page.goto('/');
      const canvas = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      const lightness = lightnessOf(canvas);
      expect(Number.isFinite(lightness), `unparsed colour: ${canvas}`).toBe(true);
      expect(lightness > 0.5).toBe(scheme === 'light');
      await context.close();
    });
  }
}
