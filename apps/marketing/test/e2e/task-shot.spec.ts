import { expect, type Page, test } from '@playwright/test';

const SHOT_FILE = /task-page-[\w-]+\.png/u;

/** Below 640 px the page shows the phone capture. */
const LAYOUTS = [
  { width: 390, height: 844, prefix: 'task-page-phone', natural: 780, ratio: 390 / 540 },
  { width: 639, height: 900, prefix: 'task-page-phone', natural: 780, ratio: 390 / 540 },
  { width: 640, height: 900, prefix: 'task-page', natural: 2400, ratio: 1.6 },
  { width: 1440, height: 900, prefix: 'task-page', natural: 2400, ratio: 1.6 },
] as const;

/** The `task-page-` files the page has asked for so far. */
const recordShotRequests = (page: Page): string[] => {
  const files: string[] = [];
  page.on('request', (request) => {
    const file = SHOT_FILE.exec(request.url())?.[0];
    if (file !== undefined) files.push(file);
  });
  return files;
};

for (const layout of LAYOUTS) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`asks only for the ${scheme} screenshot at ${layout.width} px`, async ({ page }) => {
      await page.setViewportSize(layout);
      await page.emulateMedia({ colorScheme: scheme });
      const files = recordShotRequests(page);
      await page.goto('/', { waitUntil: 'networkidle' });

      await page.locator('#pull-requests img:visible').scrollIntoViewIfNeeded();

      await expect
        .poll(() =>
          page
            .locator('#pull-requests img:visible')
            .evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
        )
        .toBe(layout.natural);
      await page.waitForLoadState('networkidle');
      expect(files).toEqual([`${layout.prefix}-${scheme}.png`]);
    });
  }
}

for (const [path, alt] of [
  ['/', 'A Task page in the Dashboard with a finding, its verdict and the diff'],
  ['/it', 'Una pagina Task nella Dashboard con un rilievo, il verdetto e la diff'],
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
    const sources = page.locator('#pull-requests source');
    await expect(sources).toHaveCount(2);
    for (const source of await sources.all()) {
      await expect(source).toHaveAttribute('width', '390');
      await expect(source).toHaveAttribute('height', '540');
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
  [320, 390 / 540],
  [390, 390 / 540],
  [1440, 1.6],
] as const) {
  test(`keeps the frame of the screenshot at ${width} px before and after it loads`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const held: (() => void)[] = [];
    await page.route(SHOT_FILE, async (route) => {
      await new Promise<void>((release) => held.push(release));
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const shot = page.locator('#pull-requests img:visible');
    const frame = async (): Promise<number> => {
      const box = await shot.boundingBox();
      return (box?.width ?? 0) / (box?.height ?? 1);
    };

    await shot.scrollIntoViewIfNeeded();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    expect(await frame()).toBeCloseTo(ratio, 1);

    for (const release of held) release();
    await expect
      .poll(() => shot.evaluate((image) => image instanceof HTMLImageElement && image.complete))
      .toBe(true);
    expect(await frame()).toBeCloseTo(ratio, 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  for (const layout of LAYOUTS) {
    for (const [device, other] of [
      ['light', 'dark'],
      ['dark', 'light'],
    ] as const) {
      test(`the screenshot follows a ${device} device at ${layout.width} px`, async ({ page }) => {
        await page.setViewportSize(layout);
        await page.emulateMedia({ colorScheme: device });
        await page.goto('/');

        const shot = page.locator('#pull-requests img:visible');
        await expect(shot).toHaveCount(1);
        await shot.scrollIntoViewIfNeeded();

        await expect
          .poll(() =>
            shot.evaluate((image) => image instanceof HTMLImageElement && image.currentSrc),
          )
          .toContain(`${layout.prefix}-${device}.png`);

        // The attribute that the colour button sets wins over the device.
        await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), other);
        await expect(shot).toHaveCount(1);
        await shot.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            shot.evaluate((image) => image instanceof HTMLImageElement && image.currentSrc),
          )
          .toContain(`${layout.prefix}-${other}.png`);
      });
    }
  }
});
