import { expect, type Page, test } from '@playwright/test';

/** The gap between the sticky header and the heading of the Modes section. */
const headingClearance = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const heading = document.querySelector('#modes h2')?.getBoundingClientRect().top ?? 0;
    return heading - header;
  });

for (const path of ['/', '/it']) {
  test(`opens ${path}#modes with the heading below the header`, async ({ page }) => {
    await page.goto(`${path}#modes`, { waitUntil: 'networkidle' });

    await expect(page.locator('#modes h2')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => headingClearance(page)).toBeGreaterThanOrEqual(0);
  });

  for (const width of [320, 390, 640, 1024, 1440]) {
    test(`keeps the Modes table whole on ${path} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);

      // A phone turns the rows into stacks, which must not cost the table its semantics.
      const table = page.locator('#modes').getByRole('table');
      await expect(table.getByRole('row')).toHaveCount(4);
      await expect(table.getByRole('columnheader')).toHaveCount(3);
      await expect(table.getByRole('rowheader')).toHaveCount(3);
      await expect(table.getByRole('cell')).toHaveCount(6);

      const overflow = await page.locator('#modes').evaluate((section) => ({
        cells: [...section.querySelectorAll('th, td, code, a')]
          .filter((element) => element.scrollWidth > element.clientWidth + 1)
          .filter((element) => element.clientWidth > 1)
          .map((element) => element.textContent),
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));

      expect(overflow.cells).toEqual([]);
      expect(overflow.page).toBeLessThanOrEqual(0);
    });
  }
}
