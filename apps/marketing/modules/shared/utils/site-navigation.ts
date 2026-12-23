export interface NavigationLink {
  /** Stable list key, also the suffix of its `marketing.nav.*` label key. */
  readonly id: string;
  /** Resolved href. Already locale-prefixed for internal routes. */
  readonly to: string;
  /** Rendered with `target="_blank"` and `rel="noreferrer"`. */
  readonly external: boolean;
}

/** A section of the home page, in the language of `localePath`. */
export function homeAnchor(localePath: (path: string) => string, fragment: string): string {
  const home = localePath('/');
  // `localePath('/')` is "/" for the default locale and "/it" otherwise; both need exactly one
  // separator before the fragment.
  return `${home === '/' ? '' : home}/#${fragment}`;
}

/**
 * Header navigation for one locale.
 *
 * Written as a plain function over `localePath` rather than a composable so it can be checked by
 * the package's plain `tsc` pass and exercised in the `unit` Vitest project: `useLocalePath` has
 * no public export from `@nuxtjs/i18n`, so a composable form would only type-check under
 * `vue-tsc`. Callers pass `useLocalePath()` in, and, for the same reason, the outbound URLs from
 * `links` rather than reading them here.
 *
 * The Modes entry is an anchor on the home page rather than a route of its own. It exists to move
 * a visitor down one page, and a URL of its own would split the landing page's ranking.
 */
export function siteNavigation(
  localePath: (path: string) => string,
  outbound: { readonly docs: string; readonly repository: string },
): readonly NavigationLink[] {
  return [
    { id: 'modes', to: homeAnchor(localePath, 'modes'), external: false },
    { id: 'pricing', to: localePath('/pricing'), external: false },
    { id: 'blog', to: localePath('/blog'), external: false },
    { id: 'docs', to: outbound.docs, external: true },
    { id: 'github', to: outbound.repository, external: true },
  ];
}
