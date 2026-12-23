# @code-zero/marketing

The public marketing site: the landing page, pricing, contact routes, and the legal documents.

Frontend only. It owns no persistence, holds no credentials, and imports no runtime package.
Unlike `apps/web` — the single deployable app that also serves the API and authentication —
this site has nothing behind it: it renders on the server only
because it exists to be crawled, prerendering every route rather than serving a live request.

## Boundaries

| Rule                        | Why                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| No runtime-package imports  | Nothing here may reach `packages/core/agent`, `packages/core/runner`, or any other runtime package. |
| No persistence, no auth     | No sign-in and no session.                                                                          |
| No secrets                  | Everything in `config/` is public by construction and ships in the client bundle.                   |
| Nitro is for rendering only | The only server routes are the ones `@nuxtjs/seo` generates (`/robots.txt`, sitemaps).              |
| No contact form             | Contact goes through GitHub Discussions, Issues, and the security policy.                           |

`@nuxt/content` keeps a local SQLite index of `content/` at build/dev time to serve queries — that
is a build-time content cache, not application persistence: it holds no user data and no
credentials, and the production build is fully prerendered static HTML.

## The home page

`app/pages/index.vue` renders these sections, in this order. Each one is a component in
`modules/home/components/`.

| Component          | Section                                                                   |
| ------------------ | ------------------------------------------------------------------------- |
| `HomeHero`         | The headline and the claims about one example change                      |
| `HomeInstall`      | `#install`: three steps with a copy button each, and what a review reads  |
| `HomeModes`        | The Modes table                                                           |
| `HomePullRequests` | The Dashboard, with a capture of a Task page                              |
| `HomePricingTable` | The Community Plan and the managed cloud. `/pricing` uses it with an `h1` |
| `HomeFaq`          | Questions before the first run                                            |
| `HomeCallToAction` | The closing action                                                        |

The commands of the install steps are data in `config/content.ts`. The root `README.md` and
`apps/docs/content/1.guide/3.installation.md` repeat them, so change the three together, and run
them in a clean environment first.

Only a jump to a section scrolls smoothly, and only without the reduced motion setting. That rule is
in `app/router.options.ts`. Do not set `scroll-behavior` in CSS: it also animates every new page and
every Back.

## Layout

Follows wolfstar.rocks' structure (a project this repo already ports several patterns from — see
the `// Ported from wolfstar.rocks` comments elsewhere): `modules/` is a project-root sibling of
`app/`, reserved for real local Nuxt modules, not a place to stash feature components.

```
app/
  app.vue                     title template, hreflang, site-wide OG defaults
  error.vue                   fatal-error shell
  router.options.ts           when a jump to a section may move
  layouts/default.vue         skip link, header, main landmark, footer
  pages/                      /, /pricing, /contact, /blog, /blog/[slug],
                               /changelog, /legal/privacy, /legal/terms
modules/
  home/                       landing-page sections (Hero, Faq, PricingTable, ...)
    index.ts                  its own local Nuxt module, registering components/
  contact/                    the contact channel list
    index.ts                  local Nuxt module, registering components/
  blog/                       the post and the post row of the listing page
    index.ts                  local Nuxt module, registering components/
  shared/                     header, footer, locale switcher, color-mode toggle, error page
    index.ts                  local Nuxt module, registering components/
  changelog/                  one entry of the changelog page
  analytics/                  reserved, not built yet: see its README.md
content/
  en/legal/                   Markdown legal documents, queried through the `legal` collection
  en/blog/                    Markdown blog posts, queried through the `blog` collection
i18n/
  i18n.config.ts               vue-i18n composer options (locales themselves stay in nuxt.config.ts)
config/
  content.ts                   page data: claims, install steps, Modes, Plans, FAQ order
content.config.ts              @nuxt/content collection definitions
```

Copy for the app's _interface_ (nav labels, buttons, section headings) lives in `@code-zero/i18n`
under `locales/<locale>/marketing.json`, so translators work from one place and Lunaria can report
staleness. `config/content.ts` holds only what is not language, such as order, code and commands, and `test/unit/content.test.ts` asserts that the two agree for every shipped locale.

Copy for _long-form content_ (privacy policy, terms of service, blog posts — prose too long to live
as a JSON string value) lives in `content/en/**` instead, with frontmatter (`title`, `description`,
and document-specific fields) declared in `content.config.ts`. It ships in English only: the
`legal` and `blog` collections both source from `en/` regardless of the visitor's UI locale, which
stays fully translated through `packages/i18n`. `test/unit/legal-content.test.ts` asserts the legal
documents carry valid frontmatter.

Site identity and outbound links are constants in `modules/shared/utils/site.ts`.

## Environment

| Variable             | Default                 | Purpose                                                      |
| -------------------- | ----------------------- | ------------------------------------------------------------ |
| `MARKETING_SITE_URL` | `http://localhost:3001` | Public origin for canonical URLs, hreflang, and the sitemap. |

`MARKETING_SITE_URL` deliberately does **not** reuse `NUXT_PUBLIC_SITE_URL`: the dashboard already
claims that name for its own custom-domain override, and a shared `.env` would otherwise point this
site's canonical URLs at the dashboard's origin. It is read at build time, so rebuild after
changing it.

## Commands

```bash
aube --filter @code-zero/marketing run dev        # http://localhost:3001
aube --filter @code-zero/marketing run build      # prerenders every route into .output/public
aube --filter @code-zero/marketing run test
aube --filter @code-zero/marketing run typecheck
aube --filter @code-zero/marketing run lint
aube --filter @code-zero/marketing run test:e2e   # browser tests, on a built site
```

The browser tests serve the last build on port 5679. Build with
`MARKETING_SITE_URL=https://code-zero.dev` first: some tests read the public address.
`test/e2e/pages.spec.ts` checks every page at 1440, 390 and 320 px in both schemes, and writes a
screenshot of each one to `test-results/`. Nothing compares those images.

## Output check

`build` runs `scripts/check-output.ts` on the prerendered files. It fails when a page makes a claim
the product cannot keep (a Plan, a trial or a sign-in that does not exist, an install command for a
package that is not published), or holds a link or an anchor that leads nowhere. It reads the text
and the attributes that a reader or a search engine gets. The rules are in
`scripts/output-problems.ts`. The legal pages are left out of the claim check for now.

After a `nuxt generate`, run it with `node scripts/check-output.ts` from this directory.

## Task page capture

The images in `public/images/task-page*.png` show the real Dashboard with invented data. To capture
them again, build the Dashboard, then run from `apps/web`:

```bash
MARKETING_SHOT=1 aube exec playwright test --project=organizations test/e2e/marketing-shot.spec.ts
```

Each file must stay at 300 kB or less.

## SEO

`@nuxtjs/seo` supplies the sitemap, `robots.txt`, canonical URLs, and the OG/Twitter defaults;
`@nuxtjs/i18n` runs on `prefix_except_default`, so `/pricing` and `/it/pricing` are separate
indexable documents cross-linked by `hreflang`. Pages declare their own metadata with
`useSeoMeta`, and `app.vue` supplies the title template and the site-wide fallbacks. The legal
pages take their `title`/`description` straight from their Markdown frontmatter instead.

Two deliberate exclusions:

- **Legal pages are `noindex, follow`.** They ship placeholder text that is explicitly not legal
  advice (see the notice at the top of each document in `content/`), and it has no business in
  search results. A deployment that replaces the content should drop the `robots` line from
  `app/pages/legal/*.vue` at the same time; the sitemap picks the routes up automatically either way,
  since they are ordinary prerendered pages.
- **`nuxt-og-image` is disabled.** It resolves fonts over the network at build time, which a build
  that must succeed offline cannot depend on. The site ships one committed image at
  `public/og-image.png`. Run `aube --filter @code-zero/marketing run share-image` after a change to
  the headline, the accepted claim, the logo or the tokens.

## Adding a home page section

1. Add the component under `modules/home/components/` and render it from `app/pages/index.vue`.
2. Add the strings to `locales/en/marketing.json` **and** `locales/it/marketing.json` in
   `packages/i18n`, then run `aube run i18n:schema`.
3. If it has data that is not language, add it to `config/content.ts`.
4. Run `aube --filter @code-zero/marketing run test`; the content contract test fails if a
   locale is missing a key.

The icon scanner cannot find an icon reached through a `:name` binding. When such an icon comes
from `config/content.ts`, add its name to `icon.clientBundle.icons` in `nuxt.config.ts`, or it
renders as an empty box.

## Adding or editing a legal document

1. Edit (or add) `content/en/legal/<name>.md`, with `title`, `description`, and `lastUpdated` (ISO
   8601 date) frontmatter matching the `legalSchema` in `content.config.ts`.
2. Bump `lastUpdated` whenever the body changes — it is the only thing that tells a returning
   visitor the document is different, and `SiteLegalPage.vue` renders it verbatim.
3. Link a new document from a page: query the `legal` collection (see `app/pages/legal/privacy.vue`
   for the pattern) and wrap the result in `<SiteLegalPage>` + `<ContentRenderer>`.
4. `aube --filter @code-zero/marketing run test` checks the frontmatter is valid and every
   document carries the not-legal-advice notice.

## Adding a blog post

1. Add `content/en/blog/<slug>.md`, with `title`, `description`, `date` (ISO 8601), `author`
   (`Code Zero contributors`), and `tag` frontmatter matching the `blogSchema` in `content.config.ts`. The
   slug becomes the URL (`/blog/<slug>`).
2. That's it — `app/pages/blog/index.vue` lists every post ordered by `date`, and
   `app/pages/blog/[slug].vue` renders it. No page or route registration needed per post.
3. A new `tag` value appears automatically in the listing page's filter chips.
