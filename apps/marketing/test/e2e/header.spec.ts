import { expect, test } from '@playwright/test';

// Italian is the longest, and the full navigation first appears at 1024 px.
for (const path of ['/', '/it']) {
  for (const width of [320, 390, 1024, 1440]) {
    test(`keeps the header inside the window on ${path} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);

      const overflow = await page.getByRole('banner').evaluate((header) => {
        const edge = document.documentElement.clientWidth;
        return {
          outside: [...header.querySelectorAll('*')]
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.width > 0 && (box.left < 0 || box.right > edge + 0.5);
            })
            .map((element) => element.outerHTML.slice(0, 80)),
          page: document.documentElement.scrollWidth - edge,
        };
      });

      expect(overflow.outside).toEqual([]);
      expect(overflow.page).toBeLessThanOrEqual(0);
    });
  }
}

for (const [path, name] of [
  ['/', 'Modes'],
  ['/it', 'Modalità'],
] as const) {
  test(`does not mark the section link as the current page on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path, { waitUntil: 'networkidle' });

    const link = page.getByRole('banner').getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).not.toHaveAttribute('aria-current', 'page');
  });
}

test('marks the Pricing link on the pricing page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pricing', { waitUntil: 'networkidle' });

  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Pricing', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(header.getByRole('link', { name: 'Modes', exact: true })).not.toHaveAttribute(
    'aria-current',
    'page',
  );
});
