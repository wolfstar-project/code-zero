import { type APIRequestContext, expect } from '@playwright/test';

const locations = async (request: APIRequestContext, path: string) => {
  const xml = await (await request.get(path)).text();
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gu), ([, url = '']) => new URL(url).pathname);
};

// The legal pages are `noindex`, so the sitemap leaves them out. The last two are error pages.
const UNLISTED = ['/legal/privacy', '/legal/terms', '/it/legal/privacy', '/it/legal/terms'];
export const ERROR_ROUTES: readonly string[] = ['/no-such-page', '/it/no-such-page'];

/** Every page of the site: what the sitemap lists, then the legal and error pages. */
export const routes = async (request: APIRequestContext) => {
  const sitemaps = await locations(request, '/sitemap_index.xml');
  const listed = (await Promise.all(sitemaps.map((path) => locations(request, path)))).flat();
  expect(listed).toContain('/it/changelog');
  return [...listed, ...UNLISTED, ...ERROR_ROUTES];
};
