import { parse, wcagContrast } from 'culori';

export type Scheme = 'light' | 'dark';

const TOKEN_NAMES = [
  'canvas',
  'panel',
  'raised',
  'line',
  'line-strong',
  'ink',
  'muted',
  'accent',
  'on-accent',
  'accent-ink',
  'ok',
  'danger',
  'link',
] as const;

export type TokenName = (typeof TOKEN_NAMES)[number];

type Tokens = Record<Scheme, Record<TokenName, string>>;

interface ContrastPair {
  fg: TokenName;
  bg: TokenName;
  min: 4.5 | 3;
}

/** Every foreground and surface pair that must stay readable, with its WCAG minimum. */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  { fg: 'ink', bg: 'canvas', min: 4.5 },
  { fg: 'ink', bg: 'panel', min: 4.5 },
  { fg: 'ink', bg: 'raised', min: 4.5 },
  { fg: 'muted', bg: 'canvas', min: 4.5 },
  { fg: 'muted', bg: 'panel', min: 4.5 },
  { fg: 'muted', bg: 'raised', min: 4.5 },
  { fg: 'canvas', bg: 'ink', min: 4.5 },
  { fg: 'on-accent', bg: 'accent', min: 4.5 },
  { fg: 'accent-ink', bg: 'canvas', min: 4.5 },
  { fg: 'accent-ink', bg: 'panel', min: 4.5 },
  { fg: 'accent-ink', bg: 'raised', min: 4.5 },
  { fg: 'ok', bg: 'canvas', min: 4.5 },
  { fg: 'ok', bg: 'panel', min: 4.5 },
  { fg: 'ok', bg: 'raised', min: 4.5 },
  { fg: 'danger', bg: 'canvas', min: 4.5 },
  { fg: 'danger', bg: 'panel', min: 4.5 },
  { fg: 'danger', bg: 'raised', min: 4.5 },
  { fg: 'link', bg: 'canvas', min: 4.5 },
  { fg: 'link', bg: 'panel', min: 4.5 },
  { fg: 'link', bg: 'raised', min: 4.5 },
  { fg: 'line-strong', bg: 'canvas', min: 3 },
  { fg: 'line-strong', bg: 'panel', min: 3 },
];

interface Rule {
  media: string;
  selectors: readonly string[];
  declarations: ReadonlyMap<string, string>;
}

interface Target {
  media: string;
  selector: string;
  scheme: Scheme;
  moreContrast: boolean;
}

const LIGHT = ':root[data-theme="light"]';
const DARK = ':root[data-theme="dark"]';
const NO_THEME = ':root:not([data-theme])';
const PREFERS_DARK = '(prefers-color-scheme:dark)';
const MORE_CONTRAST = '(prefers-contrast:more)';

/** The rules `tokens.css` uses to give each scheme its values, after normalisation. */
const TARGETS: readonly Target[] = [
  { media: '', selector: LIGHT, scheme: 'light', moreContrast: false },
  { media: '', selector: DARK, scheme: 'dark', moreContrast: false },
  { media: PREFERS_DARK, selector: NO_THEME, scheme: 'dark', moreContrast: false },
  { media: MORE_CONTRAST, selector: LIGHT, scheme: 'light', moreContrast: true },
  { media: MORE_CONTRAST, selector: DARK, scheme: 'dark', moreContrast: true },
  {
    media: `${MORE_CONTRAST}and${PREFERS_DARK}`,
    selector: NO_THEME,
    scheme: 'dark',
    moreContrast: true,
  },
];

const compact = (text: string): string => text.replaceAll(/\s+/g, '').replaceAll("'", '"');

const matchingBrace = (css: string, open: number): number => {
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') depth -= 1;
    if (depth === 0) return index;
  }
  throw new Error(`The stylesheet has an unclosed block at offset ${open}.`);
};

const parseDeclarations = (body: string): ReadonlyMap<string, string> =>
  new Map(
    body
      .split(';')
      .map((declaration) => declaration.split(':'))
      .filter(([name, ...value]) => name !== undefined && value.length > 0)
      .map(([name = '', ...value]) => [
        name.trim(),
        value.join(':').trim().replaceAll(/\s+/g, ' '),
      ]),
  );

const parseRules = (css: string, media = ''): Rule[] => {
  const rules: Rule[] = [];
  let cursor = 0;
  while (cursor < css.length) {
    const open = css.indexOf('{', cursor);
    if (open === -1) break;
    const close = matchingBrace(css, open);
    // A statement such as `@import url(…);` can sit before the prelude; keep only the prelude.
    const prelude = (css.slice(cursor, open).split(';').at(-1) ?? '').trim();
    const body = css.slice(open + 1, close);
    if (prelude.startsWith('@media')) {
      rules.push(...parseRules(body, compact(prelude.slice('@media'.length))));
    } else if (!prelude.startsWith('@')) {
      rules.push({
        media,
        selectors: prelude.split(',').map(compact),
        declarations: parseDeclarations(body),
      });
    }
    cursor = close + 1;
  }
  return rules;
};

const describeTarget = (target: Target): string =>
  `${target.selector}${target.media ? ` in @media ${target.media}` : ''}`;

const collect = (
  rules: readonly Rule[],
  scheme: Scheme,
  moreContrast: boolean,
): ReadonlyMap<TokenName, string> => {
  const values = new Map<TokenName, string>();
  const targets = TARGETS.filter(
    (target) => target.scheme === scheme && target.moreContrast === moreContrast,
  );
  const rulesOf = (target: Target) =>
    rules.filter((rule) => rule.media === target.media && rule.selectors.includes(target.selector));
  // Each block of one scheme serves a different visitor, so each must declare the same tokens.
  const declared = targets.map((target) => ({
    target,
    names: new Set(
      TOKEN_NAMES.filter((name) =>
        rulesOf(target).some((rule) => rule.declarations.has(`--cz-${name}`)),
      ),
    ),
  }));
  for (const { target, names } of declared) {
    const other = declared.find((entry) => [...entry.names].some((name) => !names.has(name)));
    const name = other && [...other.names].find((candidate) => !names.has(candidate));
    if (other && name) {
      throw new Error(
        `${describeTarget(target)} lacks --cz-${name}, which ${describeTarget(other.target)} declares. Keep the ${scheme} blocks equal.`,
      );
    }
  }
  const matching = targets.flatMap(rulesOf);
  for (const rule of matching) {
    for (const name of TOKEN_NAMES) {
      const value = rule.declarations.get(`--cz-${name}`);
      if (value === undefined) continue;
      const previous = values.get(name);
      if (previous !== undefined && previous !== value) {
        throw new Error(
          `--cz-${name} has two ${scheme} values: ${previous} and ${value}. Keep the blocks equal.`,
        );
      }
      values.set(name, value);
    }
  }
  return values;
};

const readScheme = (
  rules: readonly Rule[],
  scheme: Scheme,
  moreContrast: boolean,
): Record<TokenName, string> => {
  const base = collect(rules, scheme, false);
  // Collect the overrides even when unused, so every read checks the more-contrast blocks too.
  const contrast = collect(rules, scheme, true);
  const overrides = moreContrast ? contrast : new Map<TokenName, string>();
  const missing = TOKEN_NAMES.find((name) => !base.has(name));
  if (missing !== undefined) {
    throw new Error(`The stylesheet lacks --cz-${missing} in the ${scheme} scheme.`);
  }
  // Every name is present after the check above; the fallback only satisfies the type.
  const value = (name: TokenName): string => overrides.get(name) ?? base.get(name) ?? '';
  return {
    canvas: value('canvas'),
    panel: value('panel'),
    raised: value('raised'),
    line: value('line'),
    'line-strong': value('line-strong'),
    ink: value('ink'),
    muted: value('muted'),
    accent: value('accent'),
    'on-accent': value('on-accent'),
    'accent-ink': value('accent-ink'),
    ok: value('ok'),
    danger: value('danger'),
    link: value('link'),
  };
};

/**
 * Reads every `--cz-*` colour token of both schemes from `tokens.css`. With `moreContrast`, the
 * `prefers-contrast: more` overrides replace the base values. Throws when a token is missing or
 * when two blocks of one scheme disagree.
 */
export const readTokens = (css: string, options: { moreContrast?: boolean } = {}): Tokens => {
  const rules = parseRules(css.replaceAll(/\/\*[\s\S]*?\*\//g, ''));
  const moreContrast = options.moreContrast ?? false;
  return {
    light: readScheme(rules, 'light', moreContrast),
    dark: readScheme(rules, 'dark', moreContrast),
  };
};

const parseColour = (colour: string) => {
  const parsed = parse(colour);
  if (parsed === undefined) throw new Error(`Cannot read the colour ${colour}.`);
  return parsed;
};

/** The WCAG 2 contrast ratio of two CSS colours, from 1 to 21. */
export const contrastRatio = (foreground: string, background: string): number =>
  wcagContrast(parseColour(foreground), parseColour(background));
