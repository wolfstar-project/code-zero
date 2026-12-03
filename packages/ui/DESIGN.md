# Code Zero design contract

Every rule here can reject a change. If a change needs to break one, change this file in the same
pull request and say why.

The identity is called Instrument: near-neutral surfaces, a grotesque sans, 6 px corners, hairline
borders and solid ink actions.

## Source of truth

- `tokens.css` owns colours, fonts, focus, selection, scrollbars and the accessibility media queries.
- Apps import `tokens.css` and never restate a `--cz-*` value.
- `defineCodeZeroUno` in `src/uno.ts` is the UnoCSS configuration of every Nuxt app.
- Templates use only the theme colours: `canvas`, `panel`, `raised`, `line`, `line-strong`, `ink`,
  `muted`, `accent`, `on-accent`, `accent-ink`, `ok`, `danger`, `link`, `scrim`.
- Templates never use hex, `rgb()`, `oklch()` or named colours.
- A component never branches on the colour scheme. The tokens switch it.
- Product nouns in code, copy and docs follow `GLOSSARY.md`.

## Colour roles

- `canvas` is the page background.
- `panel` is a quiet surface: a sidebar, a code block, a card.
- `raised` is a hover or selected row and a menu surface.
- `line` is a hairline divider between regions and rows.
- `line-strong` is the border of an input or a bordered button.
- `ink` is text and the fill of the primary action.
- `muted` is secondary text.
- `ok` means verified, passed or completed.
- `danger` means failed or destructive, and nothing else.
- `link` is an inline link in prose.
- `scrim` dims the page behind a modal dialog. It has one value and darkens both schemes.
- Action, focus, selection, active navigation and the logo use `ink`.
- Running, eyebrows and decoration use `muted` or `ink`.

### `accent`

- `accent` means one thing: something waits for the signed-in Member.
- Use `accent` for the `needs you` state label and for the count of waiting decisions.
- Never use `accent` for a button, a link, focus, decoration or marketing emphasis.
- `accent` is a fill. Text on it is `on-accent`.
- Amber text or a dot on a light surface uses `accent-ink`. Plain `accent` text fails contrast there.
- A completed or running Task is never amber.
- A failed Task in a list shows a neutral marker and `danger` text. It does not compete with
  `accent`.
- No `warning` colour exists. If the Member must act, use `accent`. Otherwise use `muted`.

### Actions

- The primary action is solid `ink` with `canvas` text: the `btn-primary` shortcut.
- A screen has one primary action.
- Secondary actions are bordered with `line-strong`: the `btn-subtle` and `btn-icon` shortcuts.
- Native checkboxes and radios take `ink` through `accent-color`.

### Schemes

- With no stored preference, the scheme follows `prefers-color-scheme`.
- `data-theme="light"` or `data-theme="dark"` overrides the device setting.
- `colorMode.fallback` is `light` in every `nuxt.config.ts`.
- First paint shows the correct scheme. The CSS media query sets it before any script runs.
- `tokens.css` writes the dark values twice, once per selector. Keep both blocks equal.
- `apps/docs` maps the tokens under `.dark` too, because Docus switches schemes with a class.
- In `apps/docs`, Nuxt UI `primary` is the neutral ramp with `ink`, never amber.

## Type

- The sans is Schibsted Grotesk (`font-sans`), the default for all text.
- The mono is JetBrains Mono (`font-mono`, or the `mono` shortcut).
- Mono is for ids, paths, commands, counts in tables, timestamps and code. Mono is never body text.
- Sans weights are 400 to 700. Never use a weight above 700.
- Mono weights are 400 and 500.
- Display text (`text-display`) uses weight 600 and negative tracking (`tracking-tight`).
- Section and page headings (`text-headline`) use weight 700 and `tracking-tight`. Only
  `text-display` uses 600; the larger size carries the emphasis.
- Use the type scale in templates: `text-4xs` to `text-lg`, plus `display` and `headline` on the
  marketing site.
- Never use pixel font sizes in templates. The a11y preset warns in development.
- Never use uppercase: no `uppercase` utility and no `text-transform` in templates.
- A state label is lowercase text, for example `needs you`.

### Fonts

- Fonts are self-hosted from the `@fontsource-variable` npm packages, imported by `tokens.css`.
- No build step and no page fetches a font from a third-party host.
- Fonts use `font-display: swap`.
- The `Schibsted Grotesk Fallback` face is metric-matched to Arial, so the swap does not shift layout.
- If you change the sans font, compute new fallback metrics and update that face.
- Two font families ship. Preload at most four font files.
- The Dashboard and the marketing site preload the latin sans file in `app.vue`.
- The marketing home page also preloads the latin mono file, for the hero task log.
- A page preloads only the fonts it shows above the fold.
- The docs do not preload fonts.

## Shape, depth and motion

- Controls, tags and code blocks use a 6 px radius (`rounded-md`).
- A framed product image uses a 10 px radius.
- `rounded-full` is only for avatars, count badges and status dots.
- The Dashboard has no shadows. Depth comes from `canvas`, `panel`, `raised` and `line`.
- The only allowed shadow is on a framed product image on the marketing site.
- No decorative gradients and no background textures.
- Motion is functional only: a state change, a menu, the task log.
- A transition lasts 120 to 200 ms and does not bounce.
- Animate only `transform` and `opacity`.

## Density

- The Dashboard is dense: 34 px controls (`h-8.5`) and a 13 px body.
- The Dashboard theme sets `text-xs` to 13 px. Use `text-xs` for Dashboard body text.
- The sign-in screens (the `auth` layout) use 44 px controls.
- The shared shortcuts have no narrow screen height.
- A Dashboard control that needs a phone touch target adds `max-md:h-11` or `max-sm:h-11` itself.
- A Dashboard table row is 36 px high and shows one line.
- A 900 px high viewport shows 12 or more queue rows.
- Exception: the task table row ships at about 62 px (`py-3` and a two-line repository cell), so
  fewer rows fit. The Dashboard spec (spec 2) owns this change.
- The marketing site and the docs are comfortable: 44 px controls (`h-11`).
- Marketing and docs body text is 16 px or larger.
- Exception: marketing card, FAQ, pricing, contact and footer copy ships at 14 px (`text-sm`). The
  marketing spec (spec 3) owns this change.
- Each app defines its own `btn`, `btn-primary` and `btn-link` shortcuts at its density.
- An app may refine a shared shortcut for its density. It keeps the shared colours and radius.
- Shared shortcuts: `panel`, `mono`, `btn-subtle`, `btn-icon`, `input-field`.
- Dashboard shortcuts: `section-title`, `label-upper`, `btn`, `btn-primary`, `btn-link`, `chip`.
- Marketing shortcuts: `shell`, `section-y`, `card`, `eyebrow`, `lede`, `btn`, `btn-primary`,
  `btn-icon`, `input-field`, `btn-link`.
- `label-upper` keeps its old name. It renders text as written, never in uppercase.
- Form controls render at 16 px on narrow screens, so iOS does not zoom.

## Accessibility

- Body text and control text reach a contrast of 4.5 to 1 or more against their surface.
- Large text, control borders and state markers reach 3 to 1 or more.
- `line` is a divider and is exempt from the contrast rules.
- Each rule holds in both schemes. `src/tokens.test.ts` checks every pair in `CONTRAST_PAIRS`.
- If you change a colour value, run `aube run test --filter=@code-zero/ui`.
- State is never colour alone. A state label carries text. A Check result carries `pass` or `fail`.
- Every focusable element shows the global `:focus-visible` outline: 2 px `ink`, 2 px offset.
- No focus shortcut exists. Never override the outline in a component.
- Selected text is `canvas` on an `ink` background.
- This inversion is intentional. It reads the same way in both schemes.
- Every interactive element works with the keyboard and names itself to a screen reader.
- `prefers-contrast: more` raises `line` and `muted`. `muted` then reaches 7 to 1.
- `prefers-reduced-motion: reduce` stops animation and transitions.
- `tokens.css` handles both media queries. A component never weakens them.
- A component may add to them. The overlays also drop their motion classes under reduced motion.
- Use logical properties only (`ms-*`, `pe-*`, `start-*`). The RTL preset warns on physical ones.

## Components

- Shared components are `Cz*` components from the `@code-zero/ui/layer` Nuxt layer.
- Apps never import Reka UI directly. If a component is missing, add it to the layer.
- The app mounts `CzTooltipProvider` once, around the whole app.
- `CzTooltip` throws without `CzTooltipProvider` above it.
- The app mounts `CzToastViewport` once. Every `CzToast` renders inside it.
- A component holds no user-visible copy. Accessible names come from the app's i18n.
- A component takes each accessible name it needs as a required prop.
- An optional name prop only adds an optional control, such as a close button.
- Overlays drop their motion classes when the device prefers reduced motion.
- A skeleton pulses only under `motion-safe`. The server and the client render the same markup.
- A wrapper with `overflow: hidden` clips the focus outline of a table row. Do not use one.
- A sticky table header needs the table's parent to be the scroll container.
- Knip cannot find an unused auto-imported component. `/_design` is the component inventory.
- If you add or change a component, show every variant and state on `/_design`.
