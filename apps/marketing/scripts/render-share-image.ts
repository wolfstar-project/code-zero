/**
 * Writes `public/og-image.png`, the image that social sites show for every page. The file is
 * committed, so run this again only when the headline, the claim, the logo or the tokens change.
 * The page loads nothing from the network and reads no clock: the same inputs and the same Chromium give the same file.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { claims } from '../config/content.ts';

const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));
const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The English message at `key`. The image is in English for every locale. */
function message(dictionary: unknown, key: string): string {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (isRecord(node) ? node[part] : undefined), dictionary);
  if (typeof value !== 'string') throw new TypeError(`No English message ${key}`);
  return value;
}

/** A font of the site as a `@font-face` rule that holds the file itself. */
async function fontFace(family: string, specifier: string): Promise<string> {
  const data = await readFile(resolve(specifier), 'base64');
  return `@font-face { font-family: '${family}'; font-weight: 100 900;
    src: url(data:font/woff2;base64,${data}) format('woff2'); }`;
}

const [dictionary, tokens, logo, ...faces] = await Promise.all([
  readFile(
    join(dirname(resolve('@code-zero/i18n/package.json')), 'locales/en/marketing.json'),
    'utf8',
  ).then((json): unknown => JSON.parse(json)),
  readFile(resolve('@code-zero/ui/tokens.css'), 'utf8'),
  readFile(local('../public/logo-mark-light.svg'), 'utf8'),
  fontFace(
    'Schibsted Grotesk Variable',
    '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  ),
  fontFace(
    'JetBrains Mono Variable',
    '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  ),
]);

const claim = claims.find(({ verdict }) => verdict === 'accepted');
if (!claim) throw new Error('The hero has no accepted claim');

const text = (key: string) =>
  message(dictionary, `marketing.hero.${key}`).replaceAll('&', '&amp;').replaceAll('<', '&lt;');

// The `@import` lines of the tokens point at packages. The two faces above replace them.
const html = `<!doctype html>
<html lang="en" data-theme="light">
<style>
${faces.join('\n')}
${tokens.replaceAll(/^@import .*$/gmu, '')}
body {
  width: 1200px; height: 630px; margin: 0; padding: 72px 80px;
  display: flex; flex-direction: column; justify-content: space-between;
  background: var(--cz-canvas); color: var(--cz-ink);
}
svg { display: block; width: auto; height: 56px; align-self: flex-start; }
h1 { margin: 0; font-size: 88px; font-weight: 600; line-height: 1.05; letter-spacing: -0.045em; }
h1 span { display: block; }
figure { margin: 0; border-block-start: 1px solid var(--cz-line-strong); padding-block-start: 32px; }
p { margin: 0; font-size: 36px; }
.row { display: flex; align-items: center; gap: 24px; }
.verdict {
  font-family: var(--cz-font-mono); font-size: 32px; padding: 2px 16px;
  border: 2px solid var(--cz-ok); border-radius: 6px; color: var(--cz-ok);
}
figcaption { margin-block-start: 16px; font-size: 28px; color: var(--cz-muted); }
</style>
<body>
${logo}
<h1><span>${text('titleFirst')}</span><span>${text('titleSecond')}</span></h1>
<figure>
  <div class="row">
    <span class="verdict">${claim.verdict}</span>
    <p>${text(`claims.items.${claim.id}.claim`)}</p>
  </div>
  <figcaption>${text('claims.caption')}</figcaption>
</figure>
</body>
</html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.route('**/*', (route) => route.abort());
  await page.setContent(html);
  // A font that did not load would give a silent fallback in the committed file.
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(
      ({ family, status }) => family.endsWith('Variable') && status === 'loaded',
    ).length;
  });
  if (loaded !== faces.length) throw new Error(`Only ${loaded} of ${faces.length} fonts loaded`);
  await page.screenshot({ path: local('../public/og-image.png') });
} finally {
  await browser.close();
}
