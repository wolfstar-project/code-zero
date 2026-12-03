import { expect, test } from '@playwright/test';

test('the header and footer marks each use their own mask', async ({ page }) => {
  await page.goto('/');

  const marks = await page.evaluate(() =>
    ['header', 'footer'].map((landmark) => {
      const svg = document.querySelector(`${landmark} svg`);
      return {
        mask: svg?.querySelector('mask')?.id ?? '',
        reference: svg?.querySelector('rect[mask]')?.getAttribute('mask') ?? '',
      };
    }),
  );

  const [header, footer] = marks;
  expect(header?.mask).not.toBe('');
  expect(footer?.mask).not.toBe('');
  expect(header?.mask).not.toBe(footer?.mask);
  for (const mark of marks) expect(mark.reference).toBe(`url(#${mark.mask})`);
});

test('the SVG favicon is served', async ({ request }) => {
  const response = await request.get('/favicon.svg');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
});
