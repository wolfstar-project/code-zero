import { expect, type Page, test } from '@playwright/test';

const STEPS_URL = /\/it\/?#install$/u;
const PRICING_URL = /\/pricing\/?$/u;

declare global {
  interface Window {
    /** Each scroll that a script asked for, and whether the page was there at once. */
    scrolls?: { behavior?: ScrollBehavior; top?: number; atOnce: boolean }[];
  }
}

const recordScrolls = (page: Page) =>
  page.addInitScript(() => {
    const scrolls: NonNullable<Window['scrolls']> = [];
    const scrollTo = window.scrollTo.bind(window);
    window.scrolls = scrolls;
    Object.assign(window, {
      scrollTo: (options: ScrollToOptions) => {
        scrollTo(options);
        const { behavior, top } = options;
        scrolls.push({ behavior, top, atOnce: Math.abs(window.scrollY - (top ?? 0)) < 2 });
      },
    });
  });

const scrolls = (page: Page) => page.evaluate(() => window.scrolls ?? []);
const behaviors = async (page: Page) => (await scrolls(page)).map(({ behavior }) => behavior);

// The header is sticky, so the section must stop under it, not only its heading.
const expectStepsBelowHeader = async (page: Page) => {
  await expect(page.locator('#install h2')).toBeInViewport();
  const section = page.locator('#install');
  const header = await page.locator('header').boundingBox();
  const margin = await section.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).scrollMarginTop),
  );
  expect(margin).toBeGreaterThanOrEqual(header?.height ?? Number.POSITIVE_INFINITY);
  // Where the scroll ends, to a pixel or two. A position on the way there does not count.
  await expect
    .poll(async () => Math.abs(((await section.boundingBox())?.y ?? 0) - margin))
    .toBeLessThan(2);
};

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`Italian pricing leads to the steps, motion ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await recordScrolls(page);
    await page.goto('/it/pricing', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Fai la tua prima revisione' }).first().click();
    await expect(page).toHaveURL(STEPS_URL);
    await expectStepsBelowHeader(page);

    if (reducedMotion === 'reduce') expect(await behaviors(page)).not.toContain('smooth');
    else expect(await behaviors(page)).toContain('smooth');
  });
}

test('starts a new page at the top, and Back returns, without motion', async ({ page }) => {
  await recordScrolls(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  const link = page.locator('footer').getByRole('link', { name: 'Pricing' });
  await link.scrollIntoViewIfNeeded();
  const from = await page.evaluate(() => window.scrollY);
  expect(from).toBeGreaterThan(500);

  await link.click();
  await expect(page).toHaveURL(PRICING_URL);
  await expect.poll(async () => (await scrolls(page)).at(-1)).toMatchObject({ top: 0 });
  expect((await scrolls(page)).at(-1)?.atOnce).toBe(true);

  await page.goBack();
  await expect.poll(async () => (await scrolls(page)).at(-1)).toMatchObject({ top: from });
  expect((await scrolls(page)).at(-1)?.atOnce).toBe(true);
  expect(await behaviors(page)).not.toContain('smooth');
});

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
