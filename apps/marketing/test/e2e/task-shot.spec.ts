import { expect, type Page, test } from '@playwright/test';

const SHOT_FILE = /task-page-\w+\.png/u;

/** The `task-page-` files the page has asked for so far. */
const recordShotRequests = (page: Page): string[] => {
  const files: string[] = [];
  page.on('request', (request) => {
    const file = SHOT_FILE.exec(request.url())?.[0];
    if (file !== undefined) files.push(file);
  });
  return files;
};

test('asks for no screenshot before a scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const files = recordShotRequests(page);

  await page.goto('/', { waitUntil: 'networkidle' });

  expect(files).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`asks only for the ${scheme} screenshot after the scroll`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const files = recordShotRequests(page);
    await page.goto('/', { waitUntil: 'networkidle' });

    await page.locator('#pull-requests img:visible').scrollIntoViewIfNeeded();

    // The stand-in loads too, so wait for the width of the real file.
    await expect
      .poll(() =>
        page
          .locator('#pull-requests img:visible')
          .evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
      )
      .toBe(2400);
    await page.waitForLoadState('networkidle');
    expect(files).toEqual([`task-page-${scheme}.png`]);
  });
}

for (const [path, alt] of [
  ['/', 'A Task page in the Dashboard with its findings, its log and the diff'],
  ['/it', 'Una pagina Task nella Dashboard con i rilievi, il log e la diff'],
] as const) {
  test(`gives both screenshots on ${path} a fixed size, lazy loading and one alt`, async ({
    page,
  }) => {
    await page.goto(path);

    const images = page.locator('#pull-requests img');
    await expect(images).toHaveCount(2);
    for (const image of await images.all()) {
      await expect(image).toHaveAttribute('width', '1200');
      await expect(image).toHaveAttribute('height', '750');
      await expect(image).toHaveAttribute('loading', 'lazy');
      await expect(image).toHaveAttribute('alt', alt);
    }
  });
}

for (const [device, chosen] of [
  ['light', 'dark'],
  ['dark', 'light'],
] as const) {
  test(`the screenshot follows the ${chosen} button on a ${device} device`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: device });
    // The colour mode plugin sets the attribute while the page starts, so wait until it has.
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), chosen);
    const shot = page.locator('#pull-requests img:visible');
    await expect(shot).toHaveCount(1);
    await expect(shot).toHaveAttribute('src', new RegExp(`task-page-${chosen}`));
  });
}

for (const [width, ratio] of [
  [320, 4 / 3],
  [390, 4 / 3],
  [1440, 1.6],
] as const) {
  test(`frames the screenshot whole at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const box = await page.locator('#pull-requests img:visible').boundingBox();
    expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(ratio, 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('still shows the screenshot', async ({ page }) => {
    await page.goto('/');

    const shot = page.locator('#pull-requests img:visible');
    await shot.scrollIntoViewIfNeeded();

    await expect
      .poll(() => shot.evaluate((image) => image instanceof HTMLImageElement && image.currentSrc))
      .toContain('task-page-light.png');
  });
});
