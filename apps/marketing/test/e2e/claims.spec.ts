import { expect, test, type Locator, type Page } from '@playwright/test';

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

/**
 * Whether the focus outline is on top at each side of a tab or box. The outline spans 2 px to 4 px
 * outside the element, so a strip from 1 px to 5 px out from the middle of a side must show `ink`.
 */
async function outlineSides(page: Page, target: Locator) {
  // The page scrolls smoothly, and the box is measured right after.
  await target.evaluate((element) =>
    element.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  const box = await target.boundingBox();
  if (!box) throw new Error('The focused element has no box.');
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const strips = {
    top: { x: middle.x, y: box.y - 5, width: 1, height: 4 },
    bottom: { x: middle.x, y: box.y + box.height + 1, width: 1, height: 4 },
    start: { x: box.x - 5, y: middle.y, width: 4, height: 1 },
    // Near the top: beside the middle of the first tab the diff has a cited mark, also in `ink`.
    end: { x: box.x + box.width + 1, y: box.y + 4, width: 4, height: 1 },
  };
  const ink = await page.evaluate(() => getComputedStyle(document.body).color);
  const sides: Record<string, boolean> = {};
  for (const [side, clip] of Object.entries(strips)) {
    const png = await page.screenshot({ clip, scale: 'css' });
    sides[side] = await page.evaluate(
      async ({ data, color }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No 2d context.');
        context.drawImage(image, 0, 0);
        const seen = context.getImageData(0, 0, image.width, image.height).data;
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const wanted = context.getImageData(0, 0, 1, 1).data;
        for (let pixel = 0; pixel < seen.length; pixel += 4) {
          const close = [0, 1, 2].every(
            (channel) => Math.abs((seen[pixel + channel] ?? 0) - (wanted[channel] ?? 0)) < 40,
          );
          if (close) return true;
        }
        return false;
      },
      { data: png.toString('base64'), color: ink },
    );
  }
  return sides;
}

const WHOLE = { top: true, bottom: true, start: true, end: true };

test('shows the whole focus outline of each tab and of the code box', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.getByRole('tab').first().focus();
  for (const index of [0, 1, 2]) {
    const tab = page.getByRole('tab').nth(index);
    if (index > 0) await page.keyboard.press('ArrowDown');
    await expect(tab).toBeFocused();
    expect(await outlineSides(page, tab), `tab ${index}`).toEqual(WHOLE);
  }

  await page.keyboard.press('Tab');
  const code = panel(page).getByRole('region', { name: 'src/auth/session.ts' });
  await expect(code).toBeFocused();
  expect(await outlineSides(page, code), 'code box').toEqual(WHOLE);
});

test('runs the rows of the diff to both edges, on the light surface', async ({ page }) => {
  await open(page);

  const diff = await panel(page)
    .locator('figure')
    .evaluate((figure) => {
      const outer = figure.getBoundingClientRect();
      const region = figure.querySelector('[role="region"]');
      if (!region) throw new Error('The diff has no code box.');
      const tab = document.querySelector('[role="tab"][aria-selected="true"]');
      if (!tab) throw new Error('No tab is selected.');
      const row = figure.querySelector('[data-line]')?.getBoundingClientRect();
      const code = getComputedStyle(region);
      return {
        gaps: [(row?.left ?? 0) - outer.left, outer.right - (row?.right ?? 0)],
        surface: getComputedStyle(figure).backgroundColor,
        selected: getComputedStyle(tab).backgroundColor,
        line: Number.parseFloat(code.lineHeight) / Number.parseFloat(code.fontSize),
      };
    });

  // The figure's own start border is off in this panel, so only its end border may remain.
  expect(Math.max(...diff.gaps)).toBeLessThanOrEqual(1);
  expect(diff.surface).toBe(diff.selected);
  expect(diff.line).toBeCloseTo(1.75, 2);
});
