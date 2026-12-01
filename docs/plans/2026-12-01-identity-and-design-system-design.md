# Identity and design system: design

Date: 2026-12-01. Spec 1 of 4 in the frontend redesign.

## Intent

The dashboard, the marketing site and the docs look generic. Their structure and flows are
incomplete, and their copy is weak. The owner wants a full redesign with a new identity.

This spec defines the identity and the shared design system. The three page redesigns build on it.
They each get their own spec.

| Order | Spec                       | Scope                                                      |
| ----- | -------------------------- | ---------------------------------------------------------- |
| 1     | Identity and design system | This document: tokens, type, components, logo, `DESIGN.md` |
| 2     | Dashboard                  | `apps/web`: new structure, flows and pages                 |
| 3     | Marketing                  | `apps/marketing`: new pages and copy                       |
| 4     | Docs                       | `apps/docs`: Docus theme, new home, reordered content      |

## Goals

- One identity that is recognisable on a dense product screen, a public page and a docs page.
- Light and dark schemes with equal care. The default follows the device setting.
- A shared component layer, so the three apps stop restating controls.
- Accessible primitives for dialogs, menus, selects, tabs and tooltips.
- A design contract (`DESIGN.md`) whose rules can reject a change.

## Non-goals

- No page redesign. Existing pages keep their structure until specs 2 to 4.
- No copy rewrite. Copy changes belong to specs 2 to 4.
- No billing code. Billing screens exist only as prototypes until the backend exists.
- No change to `packages/api`, `packages/auth` or `packages/database`.
- No change to the mail templates in `packages/mail`. They hardcode the old green values. They get
  the new identity in a follow-up task after the logo is final.
- No adoption of the new components by existing pages. Existing pages keep the current shortcuts
  (`btn`, `input-field`, `chip`) until their own redesign spec replaces them.

## Anti-goals

The redesign fails if one of these is true, even when everything works.

- It looks generated: violet gradients, identical cards, emoji icons, a centred hero with two buttons.
- It is slower or heavier: Core Web Vitals worse than `main`, or intrusive animation.
- The dashboard loses density and shows less data in one screen than it does today.
- The marketing site claims a capability that does not exist today.

## Constraints

- Stack stays: Nuxt 4, UnoCSS (`presetWind4`) through `defineCodeZeroUno`, `@nuxtjs/color-mode`,
  `@nuxtjs/i18n`, Lucide icons.
- `packages/ui` stays presentation only: no runtime, auth or data imports.
- `apps/docs` stays on Docus 5. Docus uses Nuxt UI and Tailwind 4, so it consumes the tokens and
  not the component layer.
- Logical properties only. The RTL and accessibility checkers stay on in development.
- Oxlint and Oxfmt only. Knip must stay clean, so no component ships unused.
- The dev machine has 3.8 GB of RAM. The docs build can run out of memory locally; CI verifies it.

## Approaches

Three directions were prototyped on real copy and data: Instrument, Report and Console.
Prototype: <https://drop.vitehub.dev/d/t0wgk8gg8wcj/code-zero-identity-directions>.

The owner liked Instrument and Console and rejected Report as too small a change.

| Approach                                      | Trade-off                                                                   | Result |
| --------------------------------------------- | --------------------------------------------------------------------------- | ------ |
| Instrument base, Console details              | Sans reads well in long docs and blog text. Both schemes are equally strong | Picked |
| Console base, Instrument details              | Stronger character. Monospace body text is tiring in docs and blog posts    | No     |
| Console for the app, Instrument for the sites | Each surface gets its best fit. The apps look like separate products again  | No     |

An even blend of the two was not offered. A blend removes the sharp traits of both.

### Reference lock

- Primary direction: the `Instrument` items of the prototype.
- Preserve: near-neutral surfaces, grotesque sans with tight display tracking, 6 px radius,
  hairline borders in place of cards, solid ink primary actions.
- Borrow from Console, and only these:
  1. The dense queue table with a text state label per row.
  2. The self-typing task log in the marketing hero.
  3. Amber as the colour of "your turn".
- Reject: monospace body text, uppercase navigation, zero radius, the command bar.

## Identity

### Colour roles

Token names stay, but `accent` changes meaning: today it is the green brand colour, and it becomes
"your turn". A value swap alone would turn about 130 usages amber. Pull request 1 therefore sweeps
every `accent` usage and maps it by this rule:

- Action, focus, selection, active navigation, logo: `ink`.
- Success, verified, completed: `ok`.
- Running, eyebrow, decoration: `muted` or `ink`.
- Waiting on the signed-in user: stays `accent`.

The same sweep removes `uppercase` from templates. Values change too. The values below are the prototype
values. The builder converts them to `oklch` and adjusts them until every pair passes the contrast
rule under [Accessibility](#accessibility).

| Token         | Role                                              | Light     | Dark      |
| ------------- | ------------------------------------------------- | --------- | --------- |
| `canvas`      | Page background                                   | `#fbfbfa` | `#101113` |
| `panel`       | Sidebar, code block, quiet surface                | `#f2f2ef` | `#191a1d` |
| `raised`      | Hover and selected row, menu surface              | builder   | builder   |
| `line`        | Hairline divider between regions and rows         | 12% ink   | 10% ink   |
| `line-strong` | Border of an input or a bordered button (new)     | builder   | builder   |
| `ink`         | Text, primary action fill                         | `#16171a` | `#ededee` |
| `muted`       | Secondary text                                    | `#666970` | `#9397a0` |
| `accent`      | Your turn: something waits for the signed-in user | amber     | `#ffb400` |
| `on-accent`   | Text on an `accent` fill (new)                    | `#0a0a0a` | `#0a0a0a` |
| `ok`          | Verified, passed (new)                            | `#18794e` | `#4cc38a` |
| `danger`      | Failed, destructive                               | `#c62a2f` | `#ff8b85` |
| `link`        | Inline link                                       | builder   | builder   |

Rules:

- `accent` has one meaning. Use it for the count of waiting decisions and for the state label
  `needs you`. Do not use it for buttons, links, focus, decoration or marketing emphasis.
- `accent` is a fill with `on-accent` text. Amber text on a light surface fails contrast. If a
  light surface needs amber text or a dot, the builder defines a darker `accent-ink` value.
- The primary action is solid `ink` with `canvas` text. Secondary actions are bordered.
- `danger` means failure or destruction only. A failed Task in a list uses a neutral marker and
  `danger` text, so it does not compete with `accent`.
- `warning` is removed. Its usages move to `accent` when the user must act, and to `muted`
  otherwise. The implementation plan lists each usage.
- The focus ring is `ink`, 2 px, with a 2 px offset. Selection uses `ink` on `canvas`.
- `line` is a divider and is exempt from the 3 to 1 rule. `line-strong` marks the edge of a
  control and must reach 3 to 1 against its surface.
- With no stored preference the scheme follows `prefers-color-scheme`. Today the fallback is dark
  in four places: the `:root:not([data-theme='light'])` selector in `tokens.css` and
  `colorMode.fallback` in the three `nuxt.config.ts` files. All four change.

### Type

- Sans: Schibsted Grotesk, weights 400, 500, 600, 700. Mono: JetBrains Mono, weights 400, 500.
- Mono is for ids, paths, commands, counts in tables, timestamps and code. It is never body text.
- Display text uses weight 600 and negative tracking (about -0.045em at 76 px, -0.02em at 22 px).
- Uppercase is not used. State labels are lowercase text in a bordered tag.
- Fonts are self-hosted. No request goes to a third-party font host at runtime. Use
  `font-display: swap` and a metric-matched fallback so the swap does not shift layout.
- Geist is not loaded today: no font module and no `@font-face` exist, so the apps render the
  fallback. The new fonts are the first real web fonts.
- Builds must succeed offline, so font files come from an npm package or are committed. A build
  never fetches a font.

### Shape, depth and motion

- Radius: 6 px for controls, tags and code blocks. 10 px for a framed product image. Full radius
  only for avatars, count badges and status dots. This replaces the square-corner rule.
- No shadows inside the product. Depth comes from `canvas`, `panel`, `raised` and `line`.
- One shadow is registered: the framed product image on the marketing site.
- No decorative gradients. The page grid, hero halo and auth checkerboard textures are removed.
- Motion is functional: state changes, menus, the task log. 120 to 200 ms, no bounce. Animate only
  `transform` and `opacity`. `prefers-reduced-motion` stays handled in `tokens.css`.

### Density

- Dashboard: 13 px body, 34 px controls, 36 px table rows with one line, 12 or more queue rows in
  a 900 px high viewport.
- Marketing and docs: 16 px body and up, 44 px controls.
- Controls render at 16 px on narrow screens, as today, so iOS does not zoom.

### Logo

The logo starts from the `bracket tile` concept of the prototype round:
<https://drop.vitehub.dev/d/cp1wg2xmfydp/code-zero-logo-concepts>.
The system needs these assets from it: mark, horizontal lockup, `favicon.svg`, `favicon.ico`,
apple touch icon, PWA icons and the Open Graph image.

Requirements: the mark is legible at 16 px, works in one colour, and uses solid shapes or strokes
that survive at 32 px. Amber is optional and never required for recognition.

## System

### Where things live

| Piece                   | Home                                     | Consumers                  |
| ----------------------- | ---------------------------------------- | -------------------------- |
| Colour and base CSS     | `packages/ui/tokens.css`                 | web, marketing, docs       |
| UnoCSS theme, shortcuts | `packages/ui/src`                        | web, marketing             |
| Vue components          | A Nuxt layer inside `packages/ui`        | web, marketing             |
| Design contract         | `packages/ui/DESIGN.md`                  | Everyone                   |
| Docus theme mapping     | `apps/docs/app/app.css`, `app.config.ts` | docs (spec 4 completes it) |

The Nuxt layer is the author's call. The alternative, compiled Vue components built with tsdown,
adds a Vue build to a package that has none. A layer ships source, and the app's own UnoCSS scan
picks up its classes.

Interactive primitives use Reka UI, unstyled, wrapped once in the layer. An app never imports
Reka directly. Reka is a new direct dependency of `packages/ui`; today it is in the lockfile only
through Docus.

Docs get the minimum in pull request 1, so the three sites change together: `apps/docs/app/app.css`
takes the new values, drops the grid texture and sets the radius to 6 px. Docus `primary` maps to
the neutral `ink` scale, never to amber. Docus switches schemes with a `.dark` class and
`tokens.css` uses `data-theme`, so the docs stylesheet maps the tokens under both selectors.

### Components

Each component ships only when a page in this spec or the design page uses it.

| Component                | Notes                                                                    |
| ------------------------ | ------------------------------------------------------------------------ |
| Button                   | `primary` (ink), `secondary` (bordered), `ghost`, `danger`; two sizes    |
| Field controls           | Input, Textarea, Select, Checkbox, Switch, with label, hint and error    |
| Dialog                   | Reka. Focus trap, Esc closes, labelled                                   |
| Screen overlay           | Full-screen surface with its own navigation. Used by user settings later |
| Menu                     | Reka dropdown. Supports opening upward, for the user menu in the sidebar |
| Popover, Tooltip         | Reka                                                                     |
| Tabs                     | Reka                                                                     |
| Toast                    | For a recorded decision or a failed action                               |
| State label              | `needs you`, `running`, `queued`, `completed`, `failed`                  |
| Data table               | Dense rows, sticky header, selected row, keyboard row focus              |
| Avatar, Kbd, Count badge | Small atoms                                                              |
| Code block, Diff         | Mono, added and removed lines tinted with `ok` and `danger`              |
| Empty state, Skeleton    | Text first, no illustration                                              |

### `DESIGN.md`

Rewrite it to state the rules of this spec. It keeps its opening rule: a change that breaks a rule
changes the file in the same pull request and says why.

### Design page

A development-only route in `apps/web` renders every component in every state. It is the visual
test surface and the source of pull request screenshots in both schemes. It is not built into
production.

## Accessibility

- Body text and control text: contrast 4.5 to 1 or more against its surface, in both schemes.
- Large text, borders of controls and state markers: 3 to 1 or more.
- State is never colour alone. A state label carries text; a check result carries `pass` or `fail`.
- Every interactive primitive works with the keyboard and names itself to a screen reader.
- `prefers-contrast: more` keeps raising `line` and `muted`.

## Performance budget

- Two font families, at most four font files preloaded.
- No new client JavaScript except the Reka primitives a page uses.
- Measure a baseline on `main` first, with Lighthouse against a local production build: the
  marketing home and the dashboard sign-in page, which need no session. The redesign must not be
  worse on LCP, CLS or total blocking time. The repository has no tooling for this; the numbers go
  into the pull request description.

## Verification

- Screenshots of the design page in light and dark, attached to the pull request.
- A contrast report for every text and surface pair in the colour table.
- `aube run check:repo`, `lint:ci`, `typecheck`, `aube test`, `aube run build` all pass.
- Existing pages still render and work with the new tokens, checked in a browser in both schemes.

## Delivery

Three pull requests, in order.

1. Tokens, fonts, UnoCSS theme and shortcuts, `DESIGN.md`, the `accent` and `warning` sweep
   (about 60 files), and the docs stylesheet.
2. The component layer and the design page. No existing page changes.
3. Logo assets: refine the `bracket tile` mark, then export and replace the files in the three
   `public/` directories.

All three target the `redesign` branch. After pull request 1 the old layouts carry the new colours
and fonts on that branch only.

## Left to the builder

- Final `oklch` values, within the roles and the contrast rule.
- The font-loading mechanism, within the self-hosting rule.
- Component file names, props and internal structure.
- Whether the contrast check is an automated test or a script run for the pull request.

## Decisions by the owner

1. The redesign collects on a `redesign` branch. Every pull request of specs 1 to 4 targets it.
   One final pull request merges `redesign` into `main`, so the live sites change once.
2. Product terms live in `GLOSSARY.md`, created with this spec. The unit of work is a Task, not a
   run. The state label is `needs you`. The web product is the Dashboard.
3. The logo starts from the `bracket tile` concept: a zero between square brackets on a solid
   tile. Refinement and export happen in pull request 3.

## Decisions already made for specs 2 to 4

These came from the same brainstorm. They are recorded here so they are not lost.

**Dashboard**

- The home is a decision queue. What waits for the user comes first.
- The queue is a dense table with state labels.
- New areas: onboarding with GitHub App installation, repositories, task detail, organization and
  members. Billing is prototype only.
- The sidebar ends with the user's avatar. It opens a menu upward with the organization switcher
  and a link to user settings.
- User settings open as a full-screen overlay with its own URL per section. Esc closes it.

**Marketing**

- The first audience is open-source maintainers: self-hosting, open licence, a short path to the
  first read-only review.
- The hero shows a self-typing task log in observe mode, labelled as illustrative.
- Only capabilities that exist today are claimed.

**Docs**

- Docus stays. It gets the new colours, fonts, header, footer and a rebuilt home.
- The 36 content pages are reordered.
