import { expect, test } from '@playwright/test';

/** Lightness 0..1 from a computed colour: oklch() directly, rgb()/color(srgb) via relative luminance. */
function lightnessOf(color: string): number {
  const oklch = /^oklch\(\s*([\d.]+)(%?)/.exec(color);
  if (oklch) {
    const value = Number(oklch[1]);
    return oklch[2] ? value / 100 : value;
  }
  const rgb = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(color);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map((channel) => {
      const c = Number(channel) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b);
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
