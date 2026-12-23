import { expect, type Page, test } from '@playwright/test';

const STEPS_URL = /\/it\/?#install$/u;

declare global {
  interface Window {
    /** The `behavior` of every scroll that a script asked for. */
    scrolls?: (ScrollBehavior | undefined)[];
  }
}

const recordScrolls = (page: Page) =>
  page.addInitScript(() => {
    const scrolls: (ScrollBehavior | undefined)[] = [];
    const scrollTo = window.scrollTo.bind(window);
    window.scrolls = scrolls;
    Object.assign(window, {
      scrollTo: (options: ScrollToOptions) => {
        scrolls.push(options.behavior);
        scrollTo(options);
      },
    });
  });

const expectStepsBelowHeader = async (page: Page) => {
  const heading = page.locator('#install h2');
  await expect(heading).toBeInViewport();
  const header = await page.locator('header').boundingBox();
  await expect
    .poll(async () => (await heading.boundingBox())?.y)
    .toBeGreaterThan(header?.height ?? 0);
};

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`Italian pricing leads to the steps, motion ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await recordScrolls(page);
    await page.goto('/it/pricing', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Fai la tua prima revisione' }).first().click();
    await expect(page).toHaveURL(STEPS_URL);
    await expectStepsBelowHeader(page);

    // A `smooth` asked for by a script wins over the stylesheet that stops the motion.
    expect(await page.evaluate(() => window.scrolls)).not.toContain('smooth');
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior),
    ).toBe(reducedMotion === 'reduce' ? 'auto' : 'smooth');
  });
}

// The address already ends in `#install` at the second use. The page must still move.
test('leads back to the steps from the closing action', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const actions = page.getByRole('link', { name: 'Run your first review' });
  await actions.first().click();
  await expectStepsBelowHeader(page);

  await actions.last().click();
  await expect(page.locator('#install h2')).toBeInViewport();
});

for (const path of ['/', '/it']) {
  test(`keeps the commands inside their boxes at 320 px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const boxes = await page.locator('#install pre').evaluateAll((all) =>
      all.map((box) => ({
        inside: box.getBoundingClientRect().right <= document.documentElement.clientWidth,
        scrolls: getComputedStyle(box).overflowX,
      })),
    );
    expect(boxes).toEqual(Array.from({ length: 3 }, () => ({ inside: true, scrolls: 'auto' })));
    for (const button of await page.locator('#install button').all()) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
}
