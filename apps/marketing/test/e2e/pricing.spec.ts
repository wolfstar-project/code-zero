import { expect, type Page, test } from '@playwright/test';

const load = async (page: Page, path: string, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
};

for (const path of ['/pricing', '/it/pricing']) {
  test(`shows the price, then the questions, then the closing on ${path}`, async ({ page }) => {
    await load(page, path, 1440);

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('#pricing h1')).toBeVisible();
    expect(
      await page.locator('main section').evaluateAll((sections) => sections.map(({ id }) => id)),
    ).toEqual(['pricing', 'faq', 'closing']);
  });

  test(`has no horizontal scroll at 320 px and 44 px questions on ${path}`, async ({ page }) => {
    await load(page, path, 320);

    const summaries = page.locator('#faq summary');
    await expect(summaries).toHaveCount(5);
    for (const summary of await summaries.all()) {
      expect((await summary.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await summary.click();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}

// Italian has the longest action labels, and 320 px gives them the least room.
for (const path of ['/pricing', '/it/pricing']) {
  test(`keeps each pricing action on one line at 320 px on ${path}`, async ({ page }) => {
    await load(page, path, 320);

    const rows = await page.locator('#pricing .btn').evaluateAll((actions) =>
      actions.map((action) => {
        const text = document.createRange();
        text.selectNodeContents(action);
        return new Set(Array.from(text.getClientRects(), ({ top }) => Math.round(top))).size;
      }),
    );
    expect(rows).toEqual([1, 1]);
  });
}

for (const path of ['/', '/it', '/pricing', '/it/pricing']) {
  test(`has one solid action for each screen on ${path}`, async ({ page }) => {
    await load(page, path, 1440);

    const tops = await page
      .locator('.btn-primary:visible')
      .evaluateAll((actions) =>
        actions.map((action) => action.getBoundingClientRect().top + window.scrollY),
      );
    expect(tops.length).toBeGreaterThan(0);
    for (const [index, top] of tops.slice(1).entries()) {
      expect(top - (tops[index] ?? 0)).toBeGreaterThanOrEqual(900);
    }
  });
}
