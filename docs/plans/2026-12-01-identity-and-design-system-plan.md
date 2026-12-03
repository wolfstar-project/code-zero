# Identity and Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the green, square identity with the Instrument identity in the shared tokens,
add a shared component layer, and replace the logo.

**Architecture:** `packages/ui/tokens.css` stays the single source of colour. A contrast test
reads it and fails when a pair is too weak. Vue components live in a Nuxt layer inside
`packages/ui` and wrap Reka UI. Existing pages keep their structure and their shortcuts.

**Tech Stack:** Nuxt 4, UnoCSS `presetWind4`, Reka UI 2, Fontsource variable fonts, Vitest,
Playwright, `culori` for the contrast test.

**Spec:** `docs/plans/2026-12-01-identity-and-design-system-design.md`. Read it and `GLOSSARY.md`
before any task.

## Global Constraints

- Every pull request targets the `redesign` branch, never `main`.
- Create each work branch with `wt switch --create <branch> --base origin/redesign`. Never edit
  the primary checkout.
- Use `aube` for installs and scripts. Keep `pnpm-lock.yaml` as the only lockfile.
- `accent` means "waiting on the signed-in Member" and nothing else. It is a fill with `on-accent`
  text.
- The primary action is solid `ink` with `canvas` text.
- No `uppercase` utility in templates. No hex, `rgb()` or named colours in templates.
- Radius: 6 px (`rounded-md`) for controls, tags and code blocks. `rounded-full` only for avatars,
  count badges and status dots.
- No shadows in `apps/web`. No decorative gradients anywhere.
- Logical properties only (`ms-*`, `pe-*`, `start-*`).
- Body and control text contrast is 4.5 to 1 or more. Large text, control borders and state
  markers are 3 to 1 or more. `line` is exempt.
- Fonts are self-hosted from npm packages. No build step fetches a font.
- Product nouns follow `GLOSSARY.md`: Task, Inbox, `needs you`, Dashboard, Finding, Organization.
- Unit tests call an exported API and assert its result. They do not assert on file shape.
- Required checks before each pull request: `aube run check:repo`, `aube run lint:ci`,
  `aube run typecheck`, `aube test`, `aube run build`. The docs build can run out of memory on the
  3.8 GB dev machine; if it does, say so and let CI verify it.

## Review Focus

1. A visitor with no stored preference and a light device sees the light scheme on first paint,
   with no dark flash. Pinned in Task 2.
2. A Task in state `needs-human` is the only amber element on the Dashboard home. A completed or
   running Task is never amber. Pinned in Task 4.
3. With `prefers-contrast: more`, `muted` text still passes 4.5 to 1 in both schemes. Pinned in
   Task 1.
4. With `prefers-reduced-motion: reduce`, a menu and a dialog open with no animation. Pinned in
   Task 8.
5. A dialog opened from the keyboard returns focus to its trigger when Esc closes it. Pinned in
   Task 8.

---

## File Structure

| File                                                  | Responsibility                                           | PR  |
| ----------------------------------------------------- | -------------------------------------------------------- | --- |
| `packages/ui/tokens.css`                              | Colour values per scheme, base CSS, fonts faces          | 1   |
| `packages/ui/src/tokens.ts`                           | `readTokens`, `contrastRatio`, `CONTRAST_PAIRS`          | 1   |
| `packages/ui/src/tokens.test.ts`                      | Contrast rule over the shipped `tokens.css`              | 1   |
| `packages/ui/src/theme.ts`                            | UnoCSS colours and font stacks                           | 1   |
| `packages/ui/src/uno.ts`                              | Shared shortcuts                                         | 1   |
| `packages/ui/DESIGN.md`                               | The design contract                                      | 1   |
| `apps/web`, `apps/marketing` templates and `main.css` | The `accent`, `warning` and `uppercase` sweep            | 1   |
| `apps/docs/app/app.css`, `app.config.ts`              | Docus mapping of the tokens                              | 1   |
| `packages/ui/layer/nuxt.config.ts`                    | The Nuxt layer: registers `components/` with prefix `Cz` | 2   |
| `packages/ui/layer/components/*.vue`                  | One component per file                                   | 2   |
| `apps/web/dev/pages/design.vue`                       | Development-only design page                             | 2   |
| `apps/*/public/*`, `AppLogo.vue`                      | Logo assets                                              | 3   |

---

## Pull request 0: branch and baseline

### Task 0: Create `redesign` and record the baseline

**Files:** none in the repository. Output goes into the pull request 1 description.

- [ ] **Step 1: Create the branch.** Run `git push origin origin/main:refs/heads/redesign`.
      Expected: `* [new branch] origin/main -> redesign`.
- [ ] **Step 2: Build the two baseline targets from `origin/main`.** Run
      `aube run build --filter=@code-zero/marketing` and `aube run build --filter=@code-zero/web`.
- [ ] **Step 3: Measure.** Preview each build. Run Lighthouse (mobile preset) three times on the
      marketing home and on the Dashboard sign-in page `/login`. Record the median LCP, CLS and
      total blocking time of each page.
- [ ] **Step 4: Save the six numbers** in `~/scratch/code-zero-identity/baseline.md`.

---

## Pull request 1: tokens, fonts, sweep

Branch: `feat/redesign-tokens`. Title: `feat(dashboard): adopt the Instrument tokens and fonts`.

### Task 1: Contrast-checked tokens

**Files:**

- Modify: `packages/ui/tokens.css`
- Create: `packages/ui/src/tokens.ts`, `packages/ui/src/tokens.test.ts`
- Modify: `packages/ui/src/index.ts`, `packages/ui/package.json` (add dev dependency `culori`)

**Interfaces:**

- Produces:
  - `type Scheme = 'light' | 'dark'`
  - `type TokenName = 'canvas' | 'panel' | 'raised' | 'line' | 'line-strong' | 'ink' | 'muted' | 'accent' | 'on-accent' | 'accent-ink' | 'ok' | 'danger' | 'link'`
  - `readTokens(css: string, options?: { moreContrast?: boolean }): Record<Scheme, Record<TokenName, string>>`
  - `contrastRatio(foreground: string, background: string): number`
  - `CONTRAST_PAIRS: readonly { fg: TokenName; bg: TokenName; min: 4.5 | 3 }[]`
  - CSS custom properties `--cz-<TokenName>` for both schemes. `--cz-warning`, `--cz-grid` and
    `--cz-accent-glow` no longer exist.

- [ ] **Step 1: Write the failing test** in `packages/ui/src/tokens.test.ts`.

```ts
const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');

describe.each(['light', 'dark'] as const)('%s scheme', (scheme) => {
  it.each(CONTRAST_PAIRS)('$fg on $bg reaches $min', ({ fg, bg, min }) => {
    const tokens = readTokens(css)[scheme];
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });

  it('keeps muted readable when the reader asks for more contrast', () => {
    const tokens = readTokens(css, { moreContrast: true })[scheme];
    expect(contrastRatio(tokens.muted, tokens.canvas)).toBeGreaterThanOrEqual(7);
  });
});

it('rejects a stylesheet that lacks a token', () => {
  expect(() => readTokens(':root{--cz-ink: oklch(0.2 0 0)}')).toThrow(/canvas/);
});
```

`CONTRAST_PAIRS` holds exactly these rows:

| fg            | bg                          | min |
| ------------- | --------------------------- | --- |
| `ink`         | `canvas`, `panel`, `raised` | 4.5 |
| `muted`       | `canvas`, `panel`, `raised` | 4.5 |
| `canvas`      | `ink`                       | 4.5 |
| `on-accent`   | `accent`                    | 4.5 |
| `accent-ink`  | `canvas`, `panel`           | 4.5 |
| `ok`          | `canvas`, `panel`           | 4.5 |
| `danger`      | `canvas`, `panel`           | 4.5 |
| `link`        | `canvas`, `panel`           | 4.5 |
| `line-strong` | `canvas`, `panel`           | 3   |

- [ ] **Step 2: Run it.** `aube run test --filter=@code-zero/ui`. Expected: FAIL, `readTokens` is
      not defined.
- [ ] **Step 3: Implement `tokens.ts`.** `readTokens` parses the declarations of the light block,
      the dark block and, with `moreContrast`, the `prefers-contrast: more` overrides. It throws
      an `Error` that names the first missing token. `contrastRatio` uses `culori`'s
      `wcagContrast`.
- [ ] **Step 4: Rewrite the colour blocks of `tokens.css`.** Start from the spec's colour table.
      Write every value as a plain `oklch()` literal, including `line` (no `color-mix`). Choose
      `raised`, `line-strong`, `link` and `accent-ink`. Selector structure:

```css
:root,
:root[data-theme='light'] {
  color-scheme: light; /* light values */
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    color-scheme: dark; /* dark */
  }
}
:root[data-theme='dark'] {
  color-scheme: dark; /* dark values */
}
```

      Set the focus outline and `::selection` to `--cz-ink`. Keep the `prefers-contrast`,
      `prefers-reduced-motion` and 16 px mobile control rules.

- [ ] **Step 5: Adjust values until the test passes.** Run the test. Expected: PASS, 2 schemes.
- [ ] **Step 6: Commit.** `feat(ui): define the Instrument colour tokens with a contrast test`.

### Task 2: Scheme follows the device

**Files:**

- Modify: `apps/web/nuxt.config.ts:106-110`, `apps/marketing/nuxt.config.ts:60-64`,
  `apps/docs/nuxt.config.ts:55-57`
- Test: `apps/marketing/test/e2e/color-scheme.spec.ts` (create)

- [ ] **Step 1: Write the failing test.**

```ts
for (const scheme of ['light', 'dark'] as const) {
  test(`first paint follows a ${scheme} device`, async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme: scheme })).newPage();
    await page.goto('/');
    const canvas = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    const lightness = Number(/oklch\(([\d.]+)/.exec(canvas)?.[1]);
    expect(lightness > 0.5).toBe(scheme === 'light');
  });
}
```

- [ ] **Step 2: Run it.** `aube run test:e2e --filter=@code-zero/marketing`. Expected: the light
      case FAILS.
- [ ] **Step 3: Set `colorMode.fallback` to `'light'`** in the three configs. Keep
      `preference: 'system'`.
- [ ] **Step 4: Run it.** Expected: PASS, both cases.
- [ ] **Step 5: Commit.** `fix(dashboard): follow the device colour scheme on first paint`.

### Task 3: Fonts, theme, shortcuts

**Files:**

- Modify: `packages/ui/package.json` (dependencies `@fontsource-variable/schibsted-grotesk`,
  `@fontsource-variable/jetbrains-mono`)
- Modify: `packages/ui/tokens.css`, `packages/ui/src/theme.ts`, `packages/ui/src/uno.ts`,
  `packages/ui/src/uno.test.ts`
- Modify: `apps/web/uno.config.ts`, `apps/marketing/uno.config.ts`

**Interfaces:**

- Consumes: the `--cz-*` properties of Task 1.
- Produces: UnoCSS colours `ok`, `on-accent`, `line-strong`, `accent-ink`. The colour `warning`
  is gone. Font stacks: sans `'Schibsted Grotesk Variable', 'Schibsted Grotesk Fallback',
ui-sans-serif, system-ui, sans-serif`; mono `'JetBrains Mono Variable', ui-monospace,
SFMono-Regular, Consolas, monospace`. The shortcut `btn-accent` is gone.

- [ ] **Step 1: Extend `uno.test.ts`.** Add: `text-ok`, `bg-line-strong` and `text-on-accent`
      resolve to their `var(--cz-…)`; `text-warning` generates no CSS; `btn-primary` in the web
      config resolves to `var(--cz-ink)` as background.
- [ ] **Step 2: Run it.** Expected: FAIL on the new colours.
- [ ] **Step 3: Update `theme.ts` and `uno.ts`.** Add `rounded-md` to `btn-subtle`, `btn-icon`,
      `input-field` and `panel`. Control borders use `border-line-strong`. Delete `btn-accent`.
- [ ] **Step 4: Update the two app configs.** `btn-primary` becomes
      `btn border-ink bg-ink text-canvas hover:bg-ink/88`. Remove `uppercase` and `tracking-wider`
      from `label-upper`. `chip` gets `rounded-md`.
- [ ] **Step 5: Load the fonts.** In `tokens.css`, `@import` the two Fontsource `wght.css` files
      and set `--cz-font-sans` to the sans stack. Add an `@font-face` named
      `Schibsted Grotesk Fallback` with `src: local('Arial')` and `size-adjust`,
      `ascent-override`, `descent-override`, `line-gap-override`. Compute the four numbers once
      with the `fontaine` package in a script under `scripts/scratchpad/` and commit only the
      numbers.
- [ ] **Step 6: Run the tests.** Expected: PASS.
- [ ] **Step 7: Commit.** `feat(ui): load Schibsted Grotesk and JetBrains Mono, update the theme`.

### Task 4: Sweep the Dashboard

**Files:** every file under `apps/web` that `rg -l "accent|warning|uppercase|cz-grid"` lists
(about 30), plus `apps/web/app/assets/css/main.css`.

- Test: `apps/web/test/nuxt/components/task-status.spec.ts` (create or extend)

- [ ] **Step 1: Write the failing test** for `modules/dashboard/components/task/Status.vue`.

```ts
it.each(['queued', 'running', 'completed', 'failed'] as const)(
  '%s is never amber',
  async (status) => {
    const wrapper = await mountSuspended(TaskStatus, { props: { status } });
    expect(wrapper.html()).not.toMatch(/accent/);
  },
);

it('needs-human is the amber state and says "needs you"', async () => {
  const wrapper = await mountSuspended(TaskStatus, { props: { status: 'needs-human' } });
  expect(wrapper.html()).toMatch(/bg-accent/);
  expect(wrapper.text()).toBe('needs you');
});
```

- [ ] **Step 2: Run it.** `aube run test:nuxt --filter=@code-zero/web`. Expected: FAIL.
- [ ] **Step 3: Change the label.** In `packages/i18n/locales/en/dashboard.json` set
      `dashboard.status.needs-human` to `needs you`. Set the same key in `locales/it`.
- [ ] **Step 4: Sweep by the spec's rule.** Action, focus, selection, active navigation, logo:
      `ink`. Success, verified, completed: `ok`. Running, eyebrow, decoration: `muted` or `ink`.
      `warning` becomes `accent` when the Member must act, `muted` otherwise. Remove every
      `uppercase`. Replace `btn-accent` with `btn-primary` (one per screen) or `btn-subtle`.
- [ ] **Step 5: Remove the textures.** Delete the grid background from `main.css` and the
      checkerboard from `layouts/auth.vue`. The body background is `var(--cz-canvas)`.
- [ ] **Step 6: Prove the sweep.** Run `rg -n "accent" apps/web -g '*.vue' -g '*.css' -g '*.ts'`.
      Expected: only the `needs-human` state, the awaiting-approval metric and the approval box.
      Run `rg -n "warning|uppercase|cz-grid" apps/web -g '*.vue' -g '*.css'`. Expected: no result.
- [ ] **Step 7: Run the tests and look.** Run the Nuxt tests. Expected: PASS. Open `/login`, `/`,
      `/audit`, `/settings` and `/organizations` in both schemes with `dev-browser --headless`
      and save screenshots for the pull request.
- [ ] **Step 8: Commit.** `refactor(dashboard): map every accent usage to its new role`.

### Task 5: Sweep the marketing site and the docs

**Files:** the 13 files under `apps/marketing` that use `accent`, `apps/marketing/app/assets/css/main.css`,
`apps/docs/app/app.css`, `apps/docs/app/app.config.ts`.

- [ ] **Step 1: Sweep `apps/marketing`** by the same rule. Remove the hero halo and the grid.
      Primary actions use `bg-ink text-canvas`. No amber remains on this site.
- [ ] **Step 2: Prove it.** `rg -n "accent|warning|uppercase|cz-grid|accent-glow" apps/marketing -g '*.vue' -g '*.css' -g '*.ts'`.
      Expected: no result.
- [ ] **Step 3: Rewrite `apps/docs/app/app.css`.** Fonts: the two new stacks. Delete the green
      ramp. Rebuild the neutral ramp from the Task 1 values. Set `--ui-radius: 0.375rem`. Map
      `--ui-primary` to the `ink` value of each scheme. Map the tokens under `:root` and `.dark`.
      Delete the grid texture.
- [ ] **Step 4: Update `app.config.ts`.** `ui.colors.primary` becomes `'neutral'`. Delete the
      `contentSurround.linkLeading: 'rounded-none'` override.
- [ ] **Step 5: Run the marketing suites.** `aube test --filter=@code-zero/marketing` and
      `aube run test:e2e --filter=@code-zero/marketing`. Update a snapshot only after you looked
      at it. Expected: PASS.
- [ ] **Step 6: Look.** Screenshot the marketing home, pricing and one blog post, and one docs
      page, in both schemes.
- [ ] **Step 7: Commit.** `refactor(dashboard): move marketing and docs to the new tokens`.

### Task 6: `DESIGN.md` and the pull request

**Files:** Modify `packages/ui/DESIGN.md`, `CLAUDE.md` (the `packages/ui` line still fits; check it).

- [ ] **Step 1: Rewrite `DESIGN.md`** from the spec sections Colour roles, Type, Shape, depth and
      motion, Density, and Accessibility. Keep its opening rule. One rule per bullet.
- [ ] **Step 2: Measure again.** Repeat Task 0 steps 2 to 4 on this branch. Each of the six
      numbers must be equal or better. If one is worse, fix the cause before the pull request.
- [ ] **Step 3: Run the required checks.**
- [ ] **Step 4: Commit and open the pull request** against `redesign`. The description holds the
      before and after screenshots, the six baseline and six new numbers, and the test output of
      Task 1.

---

## Pull request 2: component layer

Branch: `feat/redesign-components`, based on `origin/redesign` after pull request 1 merged.
Title: `feat(dashboard): add the shared component layer`.

### Task 7: The layer

**Files:**

- Create: `packages/ui/layer/nuxt.config.ts`
- Modify: `packages/ui/package.json` (dependency `reka-ui`; `files` adds `layer`; `exports` adds
  `"./layer": "./layer/nuxt.config.ts"`), `apps/web/nuxt.config.ts`, `apps/marketing/nuxt.config.ts`
  (`extends: ['@code-zero/ui/layer']`), `knip.jsonc` (the layer directory as an entry)
- Modify: `packages/ui/src/uno.ts` (the content pipeline also scans `packages/ui/layer/**/*.vue`)

**Interfaces:**

- Produces: components auto-imported as `Cz<Name>` in both apps, for example `<CzButton>`.

- [ ] **Step 1: Write the layer config.** It registers `./components` with `prefix: 'Cz'` and
      `pathPrefix: false`.
- [ ] **Step 2: Extend it from both apps** and add the scan path.
- [ ] **Step 3: Run `aube run typecheck`.** Expected: PASS.
- [ ] **Step 4: Commit.** `feat(ui): add a Nuxt layer for shared components`.

### Task 8: Controls and overlays

**Files:**

- Create in `packages/ui/layer/components/`: `Button.vue`, `Field.vue`, `Input.vue`,
  `Textarea.vue`, `Select.vue`, `Checkbox.vue`, `Switch.vue`, `Dialog.vue`, `ScreenOverlay.vue`,
  `Menu.vue`, `Popover.vue`, `Tooltip.vue`, `Tabs.vue`, `Toast.vue`
- Test: `apps/web/test/nuxt/components/cz-controls.spec.ts`

**Interfaces (props; all text comes through slots or props, never hardcoded):**

- `CzButton`: `variant: 'primary' | 'secondary' | 'ghost' | 'danger'` (default `secondary`),
  `size: 'sm' | 'md'` (default `sm`, 34 px; `md` is 44 px), `loading?: boolean`, `to?: string`.
- `CzField`: `label: string`, `hint?: string`, `error?: string`. Its default slot receives
  `{ id, describedBy, invalid }`.
- `CzDialog`: `v-model:open`, `title: string`, `description?: string`.
- `CzScreenOverlay`: `v-model:open`, `title: string`. Slots `navigation` and default.
- `CzMenu`: `items: readonly MenuItem[]`, `side: 'top' | 'bottom'` (default `bottom`). Slot `trigger`.
  `type MenuItem = { _tag: 'action'; label: string; onSelect: () => void; danger?: boolean } | { _tag: 'link'; label: string; to: string } | { _tag: 'separator' }`
- `CzTabs`: `v-model`, `tabs: readonly { value: string; label: string }[]`.
- `CzToast`: `tone: 'neutral' | 'ok' | 'danger'`, `title: string`.

- [ ] **Step 1: Write the failing tests.** One test each:
  - `CzButton` with `variant="primary"` renders a `button` with `bg-ink`; with `to` it renders a link.
  - `CzButton` with `loading` is disabled and has `aria-busy="true"`.
  - `CzField` with `error` gives its control `aria-invalid="true"` and an `aria-describedby`
    that points at the error text.
  - `CzDialog`: press Enter on the trigger, press Escape, `document.activeElement` is the trigger.
  - `CzMenu` with `side="top"`: the content has `data-side="top"`.
  - `CzDialog` content has no `transition` and no `animation` when
    `prefers-reduced-motion: reduce` matches (stub `matchMedia`).
- [ ] **Step 2: Run them.** Expected: FAIL, components do not resolve.
- [ ] **Step 3: Implement the components** on the Reka primitives `Dialog*`, `DropdownMenu*`,
      `Popover*`, `Tooltip*`, `Tabs*`, `Select*`, `Checkbox*`, `Switch*`, `Toast*`. Animate only
      `opacity` and `transform`, 120 to 200 ms. `CzScreenOverlay` is a `Dialog` that covers the
      viewport.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(ui): add buttons, fields and overlay components`.

### Task 9: Data components

**Files:**

- Create in `packages/ui/layer/components/`: `StateLabel.vue`, `DataTable.vue`, `CountBadge.vue`,
  `Avatar.vue`, `Kbd.vue`, `CodeBlock.vue`, `Diff.vue`, `EmptyState.vue`, `Skeleton.vue`
- Test: `apps/web/test/nuxt/components/cz-data.spec.ts`

**Interfaces:**

- `CzStateLabel`: `state: 'queued' | 'running' | 'completed' | 'needs-human' | 'failed'`,
  `label: string`. Only `needs-human` uses `bg-accent text-on-accent`.
- `CzDataTable<Row>`: `columns: readonly { key: string; label: string; align?: 'start' | 'end' }[]`,
  `rows: readonly Row[]`, `rowKey: (row: Row) => string`, `v-model:selected?: string`. One scoped
  slot per column key. Emits `activate` with the row on Enter.
- `CzDiff`: `lines: readonly { _tag: 'context' | 'added' | 'removed'; text: string }[]`, `file?: string`.
- `CzCountBadge`: `count: number`, `tone: 'neutral' | 'accent'`.
- `CzAvatar`: `name: string`, `src?: string`. Without `src` it shows the initials of `name`.
- `CzEmptyState`: `title: string`, `body?: string`. Slot `action`.

- [ ] **Step 1: Write the failing tests.**
  - `CzStateLabel` shows its `label` text for each of the five states.
  - `CzDataTable`: ArrowDown moves focus to the next row; Enter emits `activate` with that row;
    with zero rows it renders its `empty` slot.
  - `CzDiff` marks an added line with the text `+` and a removed line with `-`, so the meaning
    does not depend on colour.
  - `CzAvatar` with `name="Ren Ito"` and no `src` shows `RI`. With a one-word name it shows one letter.
  - `CzCountBadge` with `count: 0` renders nothing.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the components.** Table rows are 36 px with one line of 13 px text.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(ui): add state label, data table and diff components`.

### Task 10: Design page

**Files:**

- Create: `apps/web/dev/pages/design.vue`
- Modify: `apps/web/nuxt.config.ts` (a `pages:extend` hook adds the route `/_design` only when
  `nuxt.options.dev` is true)
- Test: `apps/web/test/unit/design-route.test.ts`

- [ ] **Step 1: Write the failing test.** Extract the hook body as
      `designRoutes(dev: boolean): NuxtPage[]` in `apps/web/config/design-route.ts`. Assert
      `designRoutes(false)` is empty and `designRoutes(true)[0].path` is `/_design`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement the function, the hook and the page.** The page shows every component
      of Tasks 8 and 9 in every variant and state, and a scheme switch. It uses each component at
      least once, so Knip stays clean.
- [ ] **Step 4: Run the test and the required checks.** Expected: PASS.
- [ ] **Step 5: Screenshot `/_design`** in both schemes and open the pull request against `redesign`.
- [ ] **Step 6: Commit.** `feat(dashboard): add a development-only design page`.

---

## Pull request 3: logo

Branch: `feat/redesign-logo`. Title: `feat(dashboard): replace the logo with the bracket tile mark`.

### Task 11: Refine and replace the logo

**Files:**

- Modify: `apps/marketing/modules/shared/components/site/AppLogo.vue`
- Replace: `apps/web/public/logo-mark.svg`; `apps/docs/public/{favicon.ico,favicon.svg,logo-mark.svg,logo.svg}`;
  every file in `apps/marketing/public/` whose name starts with `logo`, `favicon`, `pwa`,
  `apple-touch-icon`, `maskable-icon` or `og-image`

- [ ] **Step 1: Refine the mark** with the `logo-designer` skill, starting from the
      `Logo · bracket tile` item of <https://drop.vitehub.dev/d/cp1wg2xmfydp/code-zero-logo-concepts>.
      Check it at 32 and 16 px. Publish the iterations to the same Drop and get the owner's choice.
- [ ] **Step 2: Export.** Run the skill's `scripts/export.sh`. Build `favicon.ico` at 48 px. The
      mark SVG uses `currentColor` for the tile, so it follows the scheme. The favicon SVG embeds a
      `prefers-color-scheme` style.
- [ ] **Step 3: Replace only the files that exist.** Rebuild `og-image.svg` with the new lockup
      and the tagline from `marketing.footer.tagline`.
- [ ] **Step 4: Run the marketing suites** (`content.test.ts` and the e2e suite reference logo
      files). Expected: PASS.
- [ ] **Step 5: Look.** Screenshot the browser tab, the header of the three apps and the Open
      Graph image.
- [ ] **Step 6: Commit and open the pull request** against `redesign`.

---

## After this plan

The mail templates still carry the old green values. Open a follow-up task for
`packages/mail/emails` once pull request 3 merged. Specs 2 to 4 follow on the same `redesign`
branch.
