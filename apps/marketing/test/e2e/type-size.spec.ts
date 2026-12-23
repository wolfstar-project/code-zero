import { expect, type Page, test } from '@playwright/test';

import { routes } from './support';

/**
 * Visible text under 16 px, or under 14 px for code (`pre`, `code`, a diff with its file name).
 * Text that only a screen reader gets does not count.
 */
const smallText = (page: Page) =>
  page.evaluate(() => {
    for (const details of document.querySelectorAll('details')) details.open = true;
    const code = 'pre, code, [data-line], figure:has(> div > div > [data-line]) > figcaption';

    const screenReaderOnly = [...document.querySelectorAll('body *')].filter((element) => {
      const { width, height } = element.getBoundingClientRect();
      return getComputedStyle(element).position === 'absolute' && width <= 1 && height <= 1;
    });

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const parents = [...document.querySelectorAll('select')] as Element[];
    while (walker.nextNode()) {
      const { textContent, parentElement } = walker.currentNode;
      if (textContent?.trim() && parentElement) parents.push(parentElement);
    }

    return parents
      .filter(
        (element) =>
          !element.closest('svg, script, style, noscript, option') &&
          element.checkVisibility({ visibilityProperty: true }) &&
          !screenReaderOnly.some((hidden) => hidden.contains(element)) &&
          Number.parseFloat(getComputedStyle(element).fontSize) < (element.closest(code) ? 14 : 16),
      )
      .map((element) => `${element.tagName} ${element.textContent?.trim().slice(0, 40)}`);
  });

test('shows no text under 16 px, and no code under 14 px', async ({ page, request }) => {
  const found: Record<string, string[]> = {};
  for (const path of await routes(request)) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
    const small = await smallText(page);
    if (small.length > 0) found[path] = small;
  }
  expect(found).toEqual({});
});

for (const [path, name] of [
  ['/', 'Open menu'],
  ['/it', 'Apri il menu'],
] as const) {
  test(`shows no small text in the open mobile menu on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('#site-mobile-menu')).toBeVisible();
    expect(await smallText(page)).toEqual([]);
  });
}
