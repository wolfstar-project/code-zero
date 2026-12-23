import { describe, expect, it } from 'vitest';

import { siteNavigation } from '../../modules/shared/utils/site-navigation.js';
import { links } from '../../modules/shared/utils/site.js';

/** Stand-in for `useLocalePath()` under the `prefix_except_default` strategy. */
function localePathFor(prefix: string): (path: string) => string {
  return (path) => (path === '/' ? prefix || '/' : `${prefix}${path}`);
}

const navigationFor = (prefix: string) =>
  siteNavigation(localePathFor(prefix), { docs: links.docs, repository: links.repository });

const target = (prefix: string, id: string) =>
  navigationFor(prefix).find((link) => link.id === id)?.to;

describe('siteNavigation', () => {
  it('lists the header entries in order', () => {
    expect(navigationFor('').map((link) => link.id)).toEqual([
      'modes',
      'pricing',
      'blog',
      'docs',
      'github',
    ]);
  });

  it('builds the home anchor without a doubled separator, in the active locale', () => {
    expect(target('', 'modes')).toBe('/#modes');
    expect(target('/it', 'modes')).toBe('/it/#modes');
  });

  it('routes internal pages through localePath', () => {
    expect(target('/it', 'pricing')).toBe('/it/pricing');
    expect(target('/it', 'blog')).toBe('/it/blog');
  });

  it('leaves external destinations untouched by the locale', () => {
    for (const prefix of ['', '/it']) {
      expect(target(prefix, 'docs')).toBe(links.docs);
      expect(target(prefix, 'github')).toBe(links.repository);
    }
  });

  it('marks only off-site destinations as external', () => {
    for (const link of navigationFor('')) {
      expect(link.external).toBe(link.to.startsWith('http'));
    }
  });
});
