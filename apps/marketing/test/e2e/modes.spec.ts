import { expect, type Page, test } from '@playwright/test';

const MODES_HASH = /#modes$/u;

/**
 * The gap between the sticky header and the top of the Modes section. The section's own padding
 * would hide a missing scroll margin if this measured the heading.
 */
const sectionClearance = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const section = document.querySelector('#modes')?.getBoundingClientRect().top ?? 0;
    return section - header;
  });

/** Waits for a scrolled page to rest. A smooth scroll passes through every position. */
const waitForScrollToRest = (page: Page) =>
  page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const frame = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still < 20) requestAnimationFrame(frame);
          else resolve(window.scrollY > 0);
        };
        requestAnimationFrame(frame);
      }),
  );

const expectSectionBelowHeader = async (page: Page) => {
  await waitForScrollToRest(page);
  await expect(page.locator('#modes h2')).toBeInViewport({ ratio: 1 });
  const clearance = await sectionClearance(page);
  expect(clearance).toBeGreaterThanOrEqual(0);
  expect(clearance).toBeLessThan(40);
};

for (const path of ['/', '/it']) {
  test(`opens ${path}#modes with the section below the header`, async ({ page }) => {
    await page.goto(`${path}#modes`, { waitUntil: 'networkidle' });

    await expectSectionBelowHeader(page);
  });

  test(`goes to the section from the mobile menu on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path, { waitUntil: 'networkidle' });

    await page.locator('[aria-controls="site-mobile-menu"]').click();
    await page.locator('#site-mobile-menu a[href$="#modes"]').click();

    await expect(page).toHaveURL(MODES_HASH);
    await expect(page.locator('#site-mobile-menu')).toBeHidden();
    await expectSectionBelowHeader(page);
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
