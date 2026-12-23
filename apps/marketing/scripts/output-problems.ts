export interface OutputPage {
  readonly path: string; // '/it/pricing', '/' for the root
  readonly html: string;
}

export type OutputProblem =
  | { _tag: 'claim'; page: string; text: string }
  | { _tag: 'link'; page: string; href: string }
  | { _tag: 'anchor'; page: string; href: string };

// "Team" and "Enterprise" are Plan names only with a capital; "your team" is a plain sentence.
const BANNED = [
  /\b(?:Team|Enterprise)\b/gu,
  /\b(?:free )?trials?\b/giu,
  /\bprova gratuita\b/giu,
  /\b(?:SSO|SCIM)\b/giu,
  /\b(?:sign in|accedi)\b/giu,
  /\bapp\.code-zero\.dev\b/giu,
  /(?<![\w.+-])(?!hello@)[\w.+-]+@code-zero\.dev\b/giu,
  /\b(?:npx|npm i(?:nstall)?) code-zero\b/giu,
  /\bdocker pull\b/giu,
];

const HIDDEN = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/giu;
const TAG = /<[a-z/!](?:"[^"]*"|'[^']*'|[^'">])*>/giu;
const ATTRIBUTE = /\s([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gu;
const ENTITY = /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/giu;
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const READ_ATTRIBUTES = new Set([
  'title',
  'content',
  'alt',
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'placeholder',
  'value',
  'href',
]);

const decode = (text: string): string =>
  text.replace(ENTITY, (entity, name: string) => {
    if (!name.startsWith('#')) return NAMED[name.toLowerCase()] ?? entity;
    const hex = name[1]?.toLowerCase() === 'x';
    return String.fromCodePoint(Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10));
  });

const SPACES = /\s+/gu;
const HTML_FILE = /(?:\/index)?\.html$/u;
const TRAILING_SLASHES = /\/+$/u;
const SCHEME = /^[a-z][a-z\d+.-]*:/iu;

const squash = (text: string): string => text.replace(SPACES, ' ');

interface ParsedPage {
  readonly path: string;
  readonly texts: readonly string[];
  readonly hrefs: readonly string[];
  readonly ids: ReadonlySet<string>;
}

function parse({ path, html }: OutputPage): ParsedPage {
  const visible = html.replace(HIDDEN, ' ');
  const attributes = [...visible.matchAll(TAG)].flatMap(([tag]) =>
    Array.from(tag.matchAll(ATTRIBUTE), (match) => ({
      name: (match[1] ?? '').toLowerCase(),
      value: decode(match[2] ?? match[3] ?? match[4] ?? ''),
    })),
  );
  const values = (keep: (name: string) => boolean): string[] =>
    attributes.filter(({ name }) => keep(name)).map(({ value }) => value);

  return {
    path,
    texts: [decode(visible.replace(TAG, ' ')), ...values((name) => READ_ATTRIBUTES.has(name))],
    hrefs: values((name) => name === 'href'),
    ids: new Set(values((name) => name === 'id')),
  };
}

function claimsOf(page: ParsedPage, allowed: readonly string[]): OutputProblem[] {
  const found = page.texts.flatMap((text) => {
    const searched = allowed.reduce(
      (rest, sentence) => rest.replaceAll(squash(sentence), ' '),
      squash(text),
    );
    return BANNED.flatMap((pattern) => Array.from(searched.matchAll(pattern), ([match]) => match));
  });

  return Array.from(new Set(found), (text) => ({ _tag: 'claim', page: page.path, text }));
}

/** `undefined` when the percent encoding is broken, which the caller reports as a dead link. */
function percentDecode(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (error instanceof URIError) return undefined;
    throw error;
  }
}

// Cloudflare and Vercel serve `/it`, `/it/` and `/it/index.html` from the same file.
export const pagePath = (path: string): string =>
  path.replace(HTML_FILE, '').replace(TRAILING_SLASHES, '') || '/';

function checkHref(
  from: ParsedPage,
  href: string,
  pages: ReadonlyMap<string, ParsedPage>,
  assets: ReadonlySet<string>,
): OutputProblem[] {
  if (SCHEME.test(href) || href.startsWith('//')) return [];

  const [beforeHash = '', ...hash] = href.split('#');
  const written = beforeHash.split('?')[0] ?? '';
  // A relative path starts from the address of the page. The host of the base is not used.
  const resolved =
    written === '' || written.startsWith('/')
      ? written
      : new URL(written, `http://site${from.path}`).pathname;
  const path = percentDecode(resolved);
  const fragment = percentDecode(hash.join('#'));
  const broken: OutputProblem[] = [{ _tag: 'link', page: from.path, href }];
  if (path === undefined || fragment === undefined) return broken;
  if (assets.has(path)) return [];

  const target = path === '' ? from : pages.get(pagePath(path));
  if (!target) return broken;

  // An empty fragment and `top` scroll to the top without an element.
  const anchored = fragment === '' || fragment === 'top' || target.ids.has(fragment);
  return anchored ? [] : [{ _tag: 'anchor', page: from.path, href }];
}

/** `assets` are the served paths that are not pages. `allowed` are sentences removed before the search. */
export function outputProblems(
  pages: readonly OutputPage[],
  assets: ReadonlySet<string>,
  allowed: readonly string[],
): readonly OutputProblem[] {
  const parsed = pages.map(parse);
  const byPath = new Map(parsed.map((page) => [pagePath(page.path), page]));

  return parsed.flatMap((page) => {
    const problems = claimsOf(page, allowed);
    for (const href of new Set(page.hrefs)) problems.push(...checkHref(page, href, byPath, assets));
    return problems;
  });
}
