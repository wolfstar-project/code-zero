import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const panel = (page: Page) => page.locator('[role="tabpanel"]:not([hidden])');

/** A click before hydration does nothing, so wait for the app first. */
async function open(page: Page, path = '/') {
  await page.goto(path, { waitUntil: 'networkidle' });
}

for (const viewport of VIEWPORTS) {
  for (const path of ['/', '/it']) {
    test(`the page keeps its height for each claim at ${viewport.width} px on ${path}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await open(page, path);
      await page.evaluate(() => document.fonts.ready);
      const tabs = page.getByRole('tab');
      const heights: number[] = [];
      for (const index of [0, 1, 2]) {
        await tabs.nth(index).click();
        await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
        heights.push(await page.evaluate(() => document.documentElement.scrollHeight));
      }

      expect(new Set(heights).size, `heights: ${heights.join(', ')}`).toBe(1);
    });
  }
}

test('shows the first answer and the caption without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');

  await expect(page.getByText('returns nothing for an unknown id')).toBeVisible();
  await expect(page.getByText('Illustrative example, not a real Task.')).toBeVisible();
  await expect(page.getByText('Line 117 awaits')).toBeHidden();
  await context.close();
});

test('marks the selected tab and a cited line in forced colours', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);

  const edge = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return { width: style.borderInlineStartWidth, style: style.borderInlineStartStyle };
      });

  for (const [marked, unmarked] of [
    ['[role="tab"][aria-selected="true"]', '[role="tab"][aria-selected="false"]'],
    [
      '[role="tabpanel"]:not([hidden]) [data-cited]',
      '[role="tabpanel"]:not([hidden]) [data-line]:not([data-cited])',
    ],
  ] as const) {
    const on = await edge(marked);
    expect(on.width).not.toBe((await edge(unmarked)).width);
    expect(on.style).toBe('solid');
  }
});

test('scrolls the code in its own box on a phone, and marks the full width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const box = panel(page).getByRole('region', { name: 'src/auth/session.ts' });

  const sizes = await box.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
    rows: Array.from(
      element.querySelectorAll('[data-line]'),
      (row) => row.getBoundingClientRect().width,
    ),
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));

  expect(sizes.scroll).toBeGreaterThan(sizes.client);
  expect(sizes.page).toBeLessThanOrEqual(sizes.viewport);
  // The tint and the mark belong to the row, so a row must be as wide as the scrolled content.
  expect(Math.min(...sizes.rows)).toBeGreaterThanOrEqual(sizes.scroll - 1);
  await expect(box).toHaveAttribute('tabindex', '0');
});

test('does not scroll the page sideways at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('shows no text of the panel under 14 px, and body text at 16 px', async ({ page }) => {
  await open(page);

  const small = await page.locator('[data-claims]').evaluate((root) =>
    [...root.querySelectorAll('*')]
      .filter((element) =>
        [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()),
      )
      .map((element) => ({
        text: element.textContent?.trim().slice(0, 30),
        size: Number.parseFloat(getComputedStyle(element).fontSize),
        code: !!element.closest('[role="region"], figure figure'),
      }))
      .filter((entry) => entry.size < (entry.code ? 14 : 16)),
  );

  expect(small).toEqual([]);
});
