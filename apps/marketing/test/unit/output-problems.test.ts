import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { outputProblems, type OutputPage } from '../../scripts/output-problems.ts';

const page = (html: string, path = '/'): OutputPage => ({ path, html });
const claims = (html: string, allowed: readonly string[] = []): string[] =>
  outputProblems([page(html)], new Set(), allowed).flatMap((p) =>
    p._tag === 'claim' ? [p.text] : [],
  );

describe('claims', () => {
  it.each([
    'Team',
    'Enterprise',
    'free trial',
    'prova gratuita',
    'SSO',
    'SCIM',
    'Sign in',
    'Accedi',
    'sales@code-zero.dev',
    'info@code-zero.dev',
    'https://app.code-zero.dev/login',
    'npx code-zero',
    'npm i code-zero',
    'docker pull ghcr.io/x',
  ])('refuses %s', (text) => {
    expect(claims(`<p>${text}</p>`)).toHaveLength(1);
  });

  it.each([
    '<meta name="description" content="Enterprise SSO">',
    '<img alt="SCIM">',
    '<button aria-label="Sign in"></button>',
    '<abbr title="SSO">x</abbr>',
    '<a href="mailto:sales@code-zero.dev">write</a>',
  ])('refuses a claim in an attribute: %s', (html) => {
    expect(claims(html)).not.toHaveLength(0);
  });

  it('reads through entities and inline tags', () => {
    expect(claims('<p>sales&#64;code-zero.dev</p>')).toHaveLength(1);
    expect(claims('<p>npm&nbsp;i <b>code-zero</b></p>')).toHaveLength(1);
  });

  it('matches short words whole, and skips scripts, styles and comments', () => {
    expect(
      claims('<p>associated, lossoscim</p><script>"SSO"</script><style>.Team{}</style><!--SCIM-->'),
    ).toEqual([]);
  });

  it('accepts the working address and the sentence that denies a trial', () => {
    const denial = "It is not ready, so there's no trial and no date.";
    const html = `<p>hello@code-zero.dev</p><p>${denial.replace("'", '&#39;')}</p>`;

    expect(claims(html, [denial])).toEqual([]);
    expect(claims('<p>Start your trial</p>', [denial])).toHaveLength(1);
  });

  it('does not take a team in a sentence for the Team Plan', () => {
    expect(claims('<p>Your team reads the code.</p>')).toEqual([]);
  });
});

describe('links', () => {
  it('reports a missing page and a missing anchor, and accepts what resolves', () => {
    const problems = outputProblems(
      [
        page(
          '<a href="/pricing"></a><a href="/gone"></a><a href="/it#install"></a><a href="/a.png"></a>',
        ),
        page('<h2 id="other"></h2>', '/it'),
        page('', '/pricing'),
      ],
      new Set(['/a.png']),
      [],
    );

    expect(problems).toEqual([
      { _tag: 'link', page: '/', href: '/gone' },
      { _tag: 'anchor', page: '/', href: '/it#install' },
    ]);
  });

  it('resolves queries, trailing slashes, encoded paths and same-page anchors', () => {
    const html = [
      '<h2 id="perch&#233;"></h2>',
      '<a href="#perch%C3%A9"></a>',
      '<a href="/it/?ref=a&amp;b=1"></a>',
      '<a href="/it/index.html"></a>',
      '<link href="/_nuxt/a%20b.js?v=1">',
      '<a href="https://example.com/gone"></a>',
      '<a href="//example.com/gone"></a>',
    ].join('');

    expect(outputProblems([page(html), page('', '/it')], new Set(['/_nuxt/a b.js']), [])).toEqual(
      [],
    );
  });

  it('reports a missing anchor on the same page and a path that cannot be decoded', () => {
    expect(outputProblems([page('<a href="#no"></a><a href="/%"></a>')], new Set(), [])).toEqual([
      { _tag: 'anchor', page: '/', href: '#no' },
      { _tag: 'link', page: '/', href: '/%' },
    ]);
  });
});

describe('other text', () => {
  it.each(['placeholder', 'value', 'aria-description', 'aria-valuetext'])(
    'refuses a claim in %s',
    (name) => {
      expect(claims(`<input ${name}="Sign in">`)).toEqual(['Sign in']);
    },
  );
});

describe('relative links', () => {
  it('reports one that leads to no file, and accepts one that does', () => {
    const problems = outputProblems(
      [
        page('<a href="pricing"></a><a href="gone"></a><a href="?page=2"></a>'),
        page(
          '<a href="../pricing#no"></a><a href="pricing"></a><a href="mailto:a@b.c"></a>',
          '/it/changelog',
        ),
        page('', '/pricing'),
        page('', '/it/pricing'),
      ],
      new Set(),
      [],
    );

    expect(problems).toEqual([
      { _tag: 'link', page: '/', href: 'gone' },
      { _tag: 'anchor', page: '/it/changelog', href: '../pricing#no' },
    ]);
  });
});

describe('check-output', () => {
  it('says that the output directory is missing', () => {
    const script = fileURLToPath(new URL('../../scripts/check-output.ts', import.meta.url));
    const run = spawnSync(process.execPath, [script, 'no-such-directory'], { encoding: 'utf8' });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('No output directory at no-such-directory');
    expect(run.stderr).not.toContain('ENOENT');
  });
});
