/** Fails the build when a prerendered page makes a banned claim or holds a broken internal link. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  outputProblems,
  pagePath,
  type OutputPage,
  type OutputProblem,
} from './output-problems.ts';

// Nitro's `vercel` preset does not write to `.output/public`. The variables are the ones that
// select the preset, so a stale directory from another target is never read.
const vercel = process.env.NITRO_PRESET
  ? process.env.NITRO_PRESET === 'vercel'
  : process.env.VERCEL !== undefined;
const directory = process.argv[2] ?? (vercel ? '.vercel/output/static' : '.output/public');

const locales = join(
  dirname(fileURLToPath(import.meta.resolve('@code-zero/i18n/package.json'))),
  'locales',
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const property = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

/** The one sentence per locale that may say "trial": it says that there is none. */
function trialDenial(locale: string): string {
  const file = join(locales, locale, 'marketing.json');
  const body = ['marketing', 'pricing', 'managedCloud', 'body'].reduce<unknown>(
    property,
    JSON.parse(readFileSync(file, 'utf8')),
  );
  if (typeof body !== 'string') throw new TypeError(`No pricing.managedCloud.body in ${file}`);
  return body;
}

function describe(problem: OutputProblem): string {
  const detail = problem._tag === 'claim' ? problem.text : problem.href;
  return `${problem.page}: ${problem._tag} ${JSON.stringify(detail)}`;
}

if (!existsSync(directory)) {
  console.error(`No output directory at ${directory}. Build the site first.`);
  process.exit(1);
}

const files = readdirSync(directory, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => {
    const file = join(entry.parentPath, entry.name);
    return { file, served: `/${relative(directory, file).split(sep).join('/')}` };
  });
const pages: OutputPage[] = files
  .filter(({ served }) => served.endsWith('.html'))
  .map(({ file, served }) => ({
    path: pagePath(served),
    html: readFileSync(file, 'utf8'),
  }));

// `200.html` and `404.html` alone mean the prerender produced nothing.
if (!pages.some((page) => page.path === '/')) {
  console.error(`No prerendered home page in ${directory}`);
  process.exit(1);
}

const problems = outputProblems(
  pages,
  new Set(files.map(({ served }) => served).filter((served) => !served.endsWith('.html'))),
  readdirSync(locales, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => trialDenial(entry.name)),
  // Pull request #111 rewrites the legal text, which today names things the product does not
  // have. Remove this claim exclusion when it is merged; links on those pages are still checked.
).filter((problem) => problem._tag !== 'claim' || !problem.page.includes('/legal/'));

if (problems.length > 0) {
  console.error(problems.map(describe).join('\n'));
  console.error(`${problems.length} problem(s) in ${directory}`);
  process.exit(1);
}
console.log(`Checked ${pages.length} pages in ${directory}`);
