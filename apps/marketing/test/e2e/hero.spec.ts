import { expect, test } from '@playwright/test';

for (const path of ['/', '/it']) {
  test(`shows the whole first claim in a 1440 by 900 window on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const reason = page.locator('[role="tabpanel"]:not([hidden]) p').last();
    await expect(reason).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

// The full navigation and the two hero columns first appear at 1024 px, and Italian is the longest.
for (const width of [1440, 1280, 1024, 640, 390, 320]) {
  test(`keeps the Italian headline whole at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/it', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const heading = await page.getByRole('heading', { level: 1 }).evaluate((element) => ({
      lines: Array.from(element.querySelectorAll('span'), (block) => ({
        // A word wider than its block paints outside it.
        overflow: block.scrollWidth - block.clientWidth,
        rows: Math.round(
          block.clientHeight / Number.parseFloat(getComputedStyle(block).lineHeight),
        ),
      })),
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));

    expect(heading.page).toBeLessThanOrEqual(0);
    expect(heading.lines).toHaveLength(2);
    for (const line of heading.lines) {
      expect(line.overflow).toBeLessThanOrEqual(0);
      // From 640 px each sentence has one row. A phone may need two.
      expect(line.rows).toBeLessThanOrEqual(width >= 640 ? 1 : 2);
    }
  });
}
