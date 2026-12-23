import { expect, type Page, test } from '@playwright/test';

import { ERROR_ROUTES, routes } from './support';

const WIDTHS = [1440, 390, 320] as const;
const SCHEMES = ['light', 'dark'] as const;

// What an error page logs: the browser for the 404 answer, then Nuxt for the error it shows.
const NOT_FOUND = /status of 404|^\[NUXT_E1005\]/u;

/** The page errors and console errors from this moment on. */
const watchErrors = (page: Page, route: string) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const expected = ERROR_ROUTES.includes(route) && NOT_FOUND.test(message.text());
    if (!expected) errors.push(message.text());
  });
  return errors;
};

// A full page screenshot does not scroll, so a lazy image would still be an empty box in it.
// A broken image fails here.
const loadImages = (page: Page) =>
  page.evaluate(async () => {
    const shown = [...document.images].filter((image) => image.checkVisibility());
    await Promise.all(
      shown.map((image) => {
        image.loading = 'eager';
        return image.decode();
      }),
    );
  });

const measure = (page: Page) =>
  page.evaluate(() => {
    const buttons = document.querySelectorAll(
      'button, summary, select, [role="button"], [role="tab"], a[class*="btn"]',
    );
    return {
      headings: document.querySelectorAll('h1').length,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      // A link that only the keyboard shows, such as the skip link, is 1 px until it is focused.
      low: [...buttons]
        .filter((element) => {
          const { width, height } = element.getBoundingClientRect();
          return (
            element.checkVisibility({ visibilityProperty: true }) && width > 1 && height < 43.5
          );
        })
        .map((element) => `${element.tagName} ${element.textContent?.trim().slice(0, 40)}`),
    };
  });

/**
 * One load for each scheme, then each width on that load. The screenshot is for a person to look
 * at: it goes to `test-results/` and nothing compares it.
 */
const check = async (page: Page, route: string, screenshot: string) => {
  const errors = watchErrors(page, route);
  const found: Record<string, unknown> = {};
  const viewport = page.viewportSize();
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(viewport ?? { width: WIDTHS[0], height: 900 });
    await page.goto(route, { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await page.evaluate(() => document.fonts.ready);
    if (scheme === 'light') {
      await loadImages(page);
      await page.screenshot({ path: screenshot, fullPage: true });
    }
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const { headings, sideways, low } = await measure(page);
      if (headings !== 1 || sideways > 0 || low.length > 0) {
        found[`${width} ${scheme}`] = { headings, sideways, low };
      }
    }
  }
  return errors.length > 0 ? { ...found, errors } : found;
};

test('every page holds at each width, in each scheme', async ({ browser, request }, testInfo) => {
  const paths = await routes(request);
  const found: Record<string, unknown> = {};
  await Promise.all(
    paths.map(async (route) => {
      const context = await browser.newContext(testInfo.project.use);
      const name = route.slice(1).replaceAll('/', '-') || 'home';
      const problems = await check(
        await context.newPage(),
        route,
        testInfo.outputPath(`${name}.png`),
      );
      await context.close();
      if (Object.keys(problems).length > 0) found[route] = problems;
    }),
  );
  expect(found).toEqual({});
});
