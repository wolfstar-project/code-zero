import { expect, type Page, test } from '@playwright/test';

const PNG_URL = /^https?:\/\/[^/]+\/og-image\.png$/u;

interface Graph {
  readonly '@graph': readonly { readonly description?: string }[];
}

const meta = (page: Page, key: string) =>
  page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute('content');

// A social site reads the HTML from the server and runs no script.
test.use({ javaScriptEnabled: false });

for (const path of ['/', '/it/pricing']) {
  test(`shares ${path} with a PNG of 1200 by 630 px`, async ({ page, request }) => {
    await page.goto(path);

    const image = (await meta(page, 'og:image')) ?? '';
    expect(image).toMatch(PNG_URL);
    expect(await meta(page, 'og:image:width')).toBe('1200');
    expect(await meta(page, 'og:image:height')).toBe('630');
    expect(await meta(page, 'og:image:alt')).toContain('Find the problem. Prove the fix.');
    expect(await meta(page, 'twitter:card')).toBe('summary_large_image');

    // The meta tag names the public origin. The file comes from the server under test.
    const response = await request.get(new URL(image).pathname);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
    const file = await response.body();
    // Width and height are the first two fields of the PNG header.
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(file.byteLength).toBeLessThan(300_000);
  });
}

for (const path of ['/', '/it']) {
  test(`describes the product in the language of ${path} in the structured data`, async ({
    page,
  }) => {
    await page.goto(path);

    const description = await meta(page, 'description');
    const json = (await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}';
    const data: Graph = JSON.parse(json);
    const graph = data['@graph'];
    expect(graph.filter((node) => node.description).map((node) => node.description)).toEqual([
      description,
      description,
    ]);
  });
}
