# Marketing Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `apps/marketing` so that a maintainer sees how Code Zero judges a claim and then
runs a first read-only review from commands on the home page.

**Architecture:** Six pull requests onto `redesign`. The first brings `main` in. The last one adds the
install steps, because it waits for a real model key; every button that leads to the steps goes
through one component, so only that component changes at the end. Page structure is typed data in
`config/content.ts`, words are in `packages/i18n`, and a check of the prerendered HTML fails the build
when a page makes a banned claim or holds a broken link.

**Tech Stack:** Nuxt 4 (prerendered), Vue 3.5, UnoCSS through `defineCodeZeroUno`, the `Cz*` layer in
`packages/ui/layer`, `@nuxtjs/i18n`, `@nuxt/content`, Vitest (`unit` and `nuxt` projects), Playwright,
Lighthouse.

**Spec:** `docs/plans/2026-12-23-marketing-design.md`. All text:
`docs/plans/2026-12-23-marketing-copy.md`. Read both, `GLOSSARY.md`, `packages/ui/DESIGN.md`, and the
`nuxt`, `vue`, `nuxt-i18n`, `unocss` and `vue-testing-best-practices` skills before any task. Visual
reference: `~/scratch/code-zero-marketing/shots/v-home-final.png` and `v-home-final-phone.png`. Port
the idea. Never copy the prototype markup.

## Global Constraints

- `apps/marketing` stays frontend only: prerendered, no session, no persistence, no runtime import.
- Never import Reka UI in the app. A component that only this site needs stays in the app.
- Body copy is 16 px or larger. Controls are 44 px. Only code (`pre`, `code`, a diff) may be smaller,
  and never under 14 px.
- One solid `btn-primary` per screen of height. Never use `accent`. No gradient, no uppercase, no icon
  tile. The registered shadow goes only on the Task page screenshot.
- Animate only `transform` and `opacity`, 120 to 200 ms. Use logical properties.
- WCAG 2.2 AA in both schemes. No horizontal page scroll at 320 px.
- English and Italian change together. Use the text in the copy file exactly. After a key change, run
  `aube run i18n:schema`; `aube run i18n:report` must show 0 missing and 0 dynamic. Never run
  `i18n:report:fix`.
- Never print `npx code-zero`, `npm i code-zero` or `docker pull`.
- LCP, CLS and total blocking time on the home are no worse than commit `df24e9f`.
- Commit subjects are Conventional Commits under 70 characters. Pull request titles use no
  `marketing` scope: the title check refuses it.
- Do not run `typecheck` and the marketing tests at the same time. Both rebuild `@code-zero/i18n`.

Checks for every task, from the worktree root, with 0 as the exit code:

```bash
aube run check:repo && aube run lint:ci && aube run typecheck
aube run i18n:report
aube -F @code-zero/marketing run test
```

## Review Focus

1. **The clipboard API is missing** (plain `http`, an embedded browser). The button selects the
   command and says "Select and copy". It never throws. Test in Task 12.
2. **"Run your first review" on `/it/pricing`.** The reader lands on `/it#install` with the heading
   below the sticky header, also with reduced motion. Test in Task 13.
3. **The site scheme differs from the device scheme.** The screenshot follows the button on the page,
   not `prefers-color-scheme`. Test in Task 8.
4. **Forced colours.** The selected claim and the cited lines stay visible when the browser drops
   shadows and backgrounds. Test in Task 5.
5. **Long Italian text.** The header, the Modes table and the buttons do not overflow at 320 px and at
   1024 px, where the full navigation first appears. Test in Tasks 7 and 14.

## File Structure

```
apps/marketing/
  config/content.ts                    claims, exampleChange, installSteps, modeRows, faqEntries, pricingPlans
  scripts/check-output.ts              command: reads .output/public, prints problems, exits 1
  scripts/output-problems.ts           pure rules the command and its tests use
  scripts/render-share-image.ts        writes public/og-image.png
  public/og-image.png                  replaces og-image.svg
  public/images/task-page-{light,dark}.png
  modules/shared/components/InlineCode.vue
  modules/shared/utils/inline-code.ts
  modules/home/components/
    Hero.vue  Claims.vue  StartLink.vue  Install.vue  CopyCommand.vue
    Modes.vue  PullRequests.vue  PricingTable.vue  Faq.vue  CallToAction.vue
  (deleted) modules/home/components/{LogoCloud,FeatureGrid}.vue
packages/ui/layer/components/Diff.vue  cited lines, one-column numbers, a larger size
```

---

## Pull request 1: bring `main` into `redesign`

Merge commit, as in #92. Title: `chore: merge main into redesign`.

### Task 1: Baseline and sync

**Files:**

- Delete: `apps/marketing/modules/contact/components/Form.vue`
- Modify (conflicts): `apps/marketing/modules/home/components/{CallToAction,Hero,PricingTable}.vue`,
  `apps/marketing/modules/shared/components/site/Header.vue`

- [ ] **Step 1: Keep the baseline build.** At `df24e9f` run `nuxt generate` for marketing. Copy
      `.output/public` to `~/cz-work/evidence/marketing-baseline/`. Task 15 measures both builds in
      one session on the same machine.
- [ ] **Step 2: Merge `origin/main`** (it holds #102 and #110; also #111 if it merged). Take the
      behaviour and the text of `main`, and the classes of `redesign`: `btn-primary` for `btn-accent`,
      no `text-accent`, no `uppercase`, weight 600 and 700.
- [ ] **Step 3: Check that nothing from `main` was lost.** Run
      `git diff origin/main -- apps/marketing/config apps/marketing/content packages/i18n/locales/{en,it}/marketing.json`.
      Expected: no output.
- [ ] **Step 4: Check that no old style came back.** Run
      `rg -n 'btn-accent|text-accent|bg-accent|border-accent|uppercase|font-750' apps/marketing/app apps/marketing/modules`.
      Expected: no output.
- [ ] **Step 5: Run the checks for every task**, then `nuxt generate`. Commit the merge.

---

## Pull request 2: guard the claims

Title: `test: fail the site build on a false claim or a broken link`.

### Task 2: Check of the prerendered pages

**Files:**

- Create: `apps/marketing/scripts/output-problems.ts`, `apps/marketing/scripts/check-output.ts`
- Modify: `apps/marketing/package.json` (`build`, `lint`), `apps/marketing/nuxt.config.ts`
  (`nodeTsConfig.include`), `knip.jsonc` if it reports the script
- Test: `apps/marketing/test/unit/output-problems.test.ts`

**Interfaces:**

- Produces:

```ts
export interface OutputPage {
  readonly path: string; // '/it/pricing', '/' for the root
  readonly html: string;
}
export type OutputProblem =
  | { _tag: 'claim'; page: string; text: string }
  | { _tag: 'link'; page: string; href: string }
  | { _tag: 'anchor'; page: string; href: string };
/** `assets` are the served paths that are not pages. `allowed` are sentences removed before the search. */
export function outputProblems(
  pages: readonly OutputPage[],
  assets: ReadonlySet<string>,
  allowed: readonly string[],
): readonly OutputProblem[];
```

- [ ] **Step 1: Write the failing tests**

```ts
const page = (html: string, path = '/'): OutputPage => ({ path, html });
const claims = (html: string, allowed: readonly string[] = []): string[] =>
  outputProblems([page(html)], new Set(), allowed).flatMap((p) =>
    p._tag === 'claim' ? [p.text] : [],
  );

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
  'https://app.code-zero.dev/login',
  'npx code-zero',
  'npm i code-zero',
  'docker pull ghcr.io/x',
])('refuses %s', (text) => expect(claims(`<p>${text}</p>`)).toHaveLength(1));

it('refuses a claim in an attribute', () =>
  expect(claims('<meta name="description" content="Enterprise SSO">')).not.toHaveLength(0));

it('accepts the working address and the sentence that denies a trial', () => {
  const denial = 'It is not ready, so there is no trial and no date.';
  expect(claims(`<p>hello@code-zero.dev</p><p>${denial}</p>`, [denial])).toEqual([]);
  expect(claims('<p>Start your trial</p>', [denial])).toHaveLength(1);
});

it('does not take a team in a sentence for the Team Plan', () =>
  expect(claims('<p>Your team reads the code.</p>')).toEqual([]));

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
```

- [ ] **Step 2: Run them.** `aube -F @code-zero/marketing exec vitest run --project unit output-problems`.
      Expected: FAIL, the module does not exist.
- [ ] **Step 3: Implement `outputProblems`.** Ignore the content of `<script>` and `<style>`. "Team"
      and "Enterprise" match only with a capital letter; the other words ignore case. Resolve `/it/`
      and `/it` as the same page. An `href` without a leading `/` or `#` is external.
- [ ] **Step 4: Implement `check-output.ts <directory>`.** It reads every `.html` file, passes the
      `pricing.managedCloud.body` text of each locale as `allowed`, prints one line per problem and
      exits 1 if there is one. If the directory holds no page, it exits 1 with a message.
- [ ] **Step 5: Set `"build": "nuxt build && node scripts/check-output.ts .output/public"`**, so the
      Build job in CI runs it. Run it. Expected: exit 0. If #111 is not on `redesign` yet, the legal
      pages fail. Then exclude `/legal/` with a comment that names #111, and remove the exclusion in
      Task 10.
- [ ] **Step 6: Prove that it fails.** Add "Enterprise" to a page, build, see exit 1, undo.
- [ ] **Step 7: Run the checks for every task. Commit** `test(marketing): check the built pages`.

---

## Pull request 3: the hero

Title: `feat: show three verdicts on the marketing home`.

### Task 3: Marketing type at 16 px

**Files:**

- Modify: `apps/marketing/uno.config.ts`, `apps/marketing/app/assets/css/main.css`,
  `apps/marketing/modules/shared/components/site/{Header,Footer}.vue`

- [ ] **Step 1: Change the shortcuts.** `btn`, `input-field`, `btn-link` and `eyebrow` use `text-base`.
      Header links, the footer text, the footer links and the copyright line use `text-base`. Footer
      links get `min-h-11`. `.prose h2` becomes 1.25rem.
- [ ] **Step 2: Look at every page** at 1440 and 390 px, light and dark. Fix a wrap or an overlap that
      the larger text causes. Keep the screenshots in `~/cz-work/evidence/marketing/`.
- [ ] **Step 3: Run the checks for every task. Commit** `style(marketing): set interface text at 16 px`.

### Task 4: Cited lines in `CzDiff`

**Files:**

- Modify: `packages/ui/layer/components/Diff.vue`, `apps/web/dev/pages/design.vue` (one example)
- Test: `apps/web/test/nuxt/components/cz-data.spec.ts`

**Interfaces:**

- Produces: three optional props. Without them the output is identical to today.

```ts
/** New line numbers to mark. `label` is read before the line, so the mark is not only visual. */
cited?: { readonly lines: readonly number[]; readonly label: string };
/** `new` shows one number column, for a text that says "line 115". Default `both`. */
numbers?: 'both' | 'new';
/** `md` is 14 px, for marketing. Default `sm`. */
size?: 'sm' | 'md';
```

- [ ] **Step 1: Write the failing tests**

```ts
const LINES = [
  { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
  { _tag: 'removed', text: 'b', oldLine: 2 },
  { _tag: 'added', text: 'c', newLine: 2 },
] as const;

it('marks only the cited new lines and names the mark', async () => {
  const wrapper = await mountSuspended(CzDiff, {
    props: { lines: LINES, cited: { lines: [2], label: 'cited line' } },
  });
  const cited = wrapper.findAll('[data-cited]');
  expect(cited).toHaveLength(1);
  expect(cited[0]?.text()).toContain('cited line');
  expect(cited[0]?.text()).toContain('c');
});

it('shows one number column when asked', async () => {
  const wrapper = await mountSuspended(CzDiff, { props: { lines: LINES, numbers: 'new' } });
  expect(wrapper.findAll('[data-gutter-old]')).toHaveLength(0);
  expect(wrapper.findAll('[data-gutter-new]').map((cell) => cell.text())).toEqual(['1', '', '2']);
});
```

- [ ] **Step 2: Run them.** `aube -F @code-zero/web exec vitest run --project nuxt cz-data`. Expected:
      FAIL.
- [ ] **Step 3: Implement.** The mark is a 3 px inline-start **border** in `ink`, because forced
      colours drop a shadow. Every other row has a transparent border of the same width when `cited`
      is set, so no text moves.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the older `CzDiff` tests still pass.
- [ ] **Step 5: Run the checks for every task and the web tests. Commit**
      `feat(ui): mark cited lines in CzDiff`.

### Task 5: The claims panel

**Files:**

- Create: `apps/marketing/modules/shared/utils/inline-code.ts`,
  `apps/marketing/modules/shared/components/InlineCode.vue`,
  `apps/marketing/modules/home/components/Claims.vue`
- Modify: `apps/marketing/config/content.ts`, both `marketing.json` files, the schema
- Test: `apps/marketing/test/unit/{inline-code,content}.test.ts`,
  `apps/marketing/test/nuxt/components/Claims.spec.ts`, `apps/marketing/test/e2e/claims.spec.ts`

**Interfaces:**

- Consumes: `CzDiff` from Task 4.
- Produces:

```ts
// inline-code.ts. An unpaired backtick stays as text.
export type InlinePart = { readonly _tag: 'text' | 'code'; readonly value: string };
export function inlineParts(message: string): readonly InlinePart[];
// <InlineCode :text="$t('...')" />

// config/content.ts
export interface Claim {
  readonly id: 'order' | 'await' | 'retry';
  readonly verdict: 'accepted' | 'rejected' | 'inconclusive';
  readonly citedLines: readonly number[];
}
export const claims: readonly Claim[]; // order accepted [115, 116]; await rejected [117]; retry inconclusive []
export const exampleChange: {
  readonly file: 'src/auth/session.ts';
  readonly lines: readonly DiffLine[];
};
```

The example change. A context line and an added line carry `newLine` only, because the text cites new
line numbers:

```text
113   export async function resumeSession(id: string) {
114     const session = await store.get(id);
115 +   const token = session.refreshToken;
116     if (!session) return unauthorized();
    -   const next = await refresh(session.refreshToken);
117 +   const next = await refresh(token);
118     return store.put(id, { ...session, ...next });
119   }
```

- [ ] **Step 1: Write the failing unit tests.** In `content.test.ts`, each claim also has `claim` and
      `reason` in every locale.

```ts
expect(inlineParts('run `a` now')).toEqual([
  { _tag: 'text', value: 'run ' },
  { _tag: 'code', value: 'a' },
  { _tag: 'text', value: ' now' },
]);
expect(inlineParts('a ` b')).toEqual([{ _tag: 'text', value: 'a ` b' }]);
expect(inlineParts('')).toEqual([]);
```

```ts
it.each(claims.flatMap((claim) => claim.citedLines.map((line) => [claim.id, line] as const)))(
  'claim %s cites line %i of the example',
  (_id, line) => expect(exampleChange.lines.some((entry) => entry.newLine === line)).toBe(true),
);
```

- [ ] **Step 2: Write the failing component tests** in `Claims.spec.ts`:

```ts
it('puts all three answers in the page and shows only the first', async () => {
  const panels = (await mountSuspended(Claims)).findAll('[role="tabpanel"]');
  expect(panels).toHaveLength(3);
  expect(panels.map((panel) => panel.attributes('hidden') === undefined)).toEqual([
    true,
    false,
    false,
  ]);
  expect(panels.map((panel) => panel.get('[data-verdict]').text())).toEqual([
    'accepted',
    'rejected',
    'inconclusive',
  ]);
});

it.each([
  ['ArrowDown', 0, 1],
  ['ArrowUp', 0, 2],
  ['ArrowDown', 2, 0],
  ['End', 0, 2],
  ['Home', 2, 0],
])('%s moves from claim %i to claim %i', async (key, from, to) => {
  const wrapper = await mountSuspended(Claims, { attachTo: document.body });
  const tabs = wrapper.findAll('[role="tab"]');
  await tabs[from]?.trigger('click');
  await tabs[from]?.trigger('keydown', { key });
  expect(tabs[to]?.attributes('aria-selected')).toBe('true');
  expect(tabs[to]?.attributes('tabindex')).toBe('0');
  expect(document.activeElement).toBe(tabs[to]?.element);
  wrapper.unmount();
});
```

- [ ] **Step 3: Write the failing browser tests** in `claims.spec.ts`:
  - The page height is the same for each of the three claims, at 1440 and at 390 px.
  - With `javaScriptEnabled: false`, the first reason is visible and the caption is visible.
  - With `page.emulateMedia({ forcedColors: 'active' })`, the selected tab and an unselected tab have a
    different computed `border-inline-start-color`, and so do a cited line and a line that is not.
  - At 390 px the code box scrolls (`scrollWidth > clientWidth`) and the document does not.
- [ ] **Step 4: Run all of them.** Expected: FAIL.
- [ ] **Step 5: Implement.** Follow the WAI-ARIA tabs pattern with `aria-orientation="vertical"` and
      automatic activation. All panels sit in one grid cell, and a panel that is not selected is
      `hidden` with `visibility: hidden` in place of `display: none`; this keeps the tallest height
      and hides it from assistive technology. The selected tab has weight 600 and a 3 px `ink`
      border. The verdict is a word in `ok`, `danger` or `muted`, with `data-verdict`. The caption is
      `figcaption` text at 16 px, outside the panels.
- [ ] **Step 6: Run the tests again.** Expected: PASS.
- [ ] **Step 7: Run the checks for every task. Commit** `feat(marketing): add the three claims panel`.

### Task 6: The hero and the start link

**Files:**

- Create: `apps/marketing/modules/home/components/StartLink.vue`
- Modify: `apps/marketing/modules/home/components/Hero.vue`, `apps/marketing/app/pages/index.vue`,
  both `marketing.json` files, the schema
- Test: `apps/marketing/test/nuxt/components/Hero.spec.ts`

**Interfaces:**

- Produces: `<HomeStartLink variant="primary" | "secondary" />`, the only component that knows where
  "Run your first review" leads. Until Task 13 it opens `links.installation`.

- [ ] **Step 1: Write the failing test.** The hero has one `h1` with the text "Find the problem. Prove
      the fix.", exactly one `.btn-primary`, a link to `links.docs`, and the claims panel.
- [ ] **Step 2: Implement.** Use the `display` step at weight 600 with `-0.045em` tracking, two lines
      on the start side, the subtitle and actions on the end side, and the panel below at full width.
      Each title line is its own block, with a space between them for a screen reader. Delete the
      self-typing log and its keys (`eyebrow`, `note`, `terminal*`). Update the comment on the mono
      preload: the hero diff needs it.
- [ ] **Step 3: Set the home title and description** from the copy file.
- [ ] **Step 4: Compare with `final-top.png`** at 1440 and 390 px, light and dark. The first claim is
      visible in a 1440 by 900 window.
- [ ] **Step 5: Run the checks for every task, `nuxt generate`, `check-output` and Playwright. Commit**
      `feat(marketing): rebuild the hero around the claims`.

---

## Pull request 4: the rest of the home

Title: `feat: rebuild the marketing home sections`.

### Task 7: Modes and navigation

**Files:**

- Create: `apps/marketing/modules/home/components/Modes.vue`
- Modify: `apps/marketing/config/content.ts`, `apps/marketing/modules/shared/utils/{site,site-navigation}.ts`,
  `apps/marketing/modules/shared/components/site/Header.vue`, `apps/marketing/app/pages/index.vue`,
  both `marketing.json` files, the schema
- Test: `apps/marketing/test/unit/site-navigation.test.ts`,
  `apps/marketing/test/nuxt/components/{Modes,Header}.spec.ts`, `apps/marketing/test/e2e/header.spec.ts`

**Interfaces:**

- Produces: `modeRows: readonly { id: 'observe' | 'fix' | 'autonomous'; modes: readonly string[] }[]`
  (the first row holds `['observe', 'suggest']`), `links.safety`
  (`https://docs.code-zero.dev/guide/safety`), and
  `siteNavigation(localePath, { docs, repository })`.

- [ ] **Step 1: Write the failing tests.**
  - `siteNavigation` returns the ids `modes, pricing, blog, docs, github` in this order. `modes` is
    `/#modes`, and `/it/#modes` in Italian. `docs` and `github` are external.
  - `Modes` renders a `table` with three body rows. Each row starts with `th[scope="row"]`. The first
    one reads `observe` and `suggest`. The section id is `modes`.
  - The header holds no `.btn-primary`. The primary action belongs to the page.
  - Browser, on `/` and `/it`, at 320, 390, 1024 and 1440 px: no element of the header passes the
    viewport edge, and the page has no horizontal scroll.
- [ ] **Step 2: Implement.** GitHub is a navigation link, so the separate button goes. Below 640 px
      each table row becomes a stack: Mode, writes, what it does. Keep the table semantics. The Mode
      names are `code`. `links.safety` follows the table.
- [ ] **Step 3: Run the checks for every task and Playwright. Commit**
      `feat(marketing): add the Modes table and its navigation`.

### Task 8: The Task page screenshot

**Files:**

- Create: `apps/web/test/e2e/marketing-shot.spec.ts`,
  `apps/marketing/public/images/task-page-{light,dark}.png`,
  `apps/marketing/modules/home/components/PullRequests.vue`
- Modify: `apps/marketing/modules/shared/utils/site.ts` (`links.deployment`:
  `https://docs.code-zero.dev/guide/deployment`), `apps/marketing/app/pages/index.vue`, both
  `marketing.json` files, the schema
- Test: `apps/marketing/test/e2e/task-shot.spec.ts`

- [ ] **Step 1: Write the capture.** The spec skips unless `MARKETING_SHOT=1`. It seeds the `busy`
      Dashboard, opens `/tasks/task-0002` in light and in dark at 1200 by 750 px and scale 2, waits for
      the fonts and writes the two files. Override the seeded name "Operator": the glossary bans the
      word. Use "Sam Rivera".
- [ ] **Step 2: Look at both images.** They show findings with verdicts, the diff, the log and the
      decision. They show no error, no loading state and no real person or repository. Each file is
      300 kB or less; reduce the palette if it is larger.
- [ ] **Step 3: Write the failing browser tests.** Before any scroll at 1440 by 900 px, no request for
      `task-page-` is made. Both images have `width="1200"`, `height="750"`, `loading="lazy"` and the
      same `alt`. The third test:

```ts
for (const [device, chosen] of [
  ['light', 'dark'],
  ['dark', 'light'],
] as const) {
  test(`the screenshot follows the ${chosen} button on a ${device} device`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: device });
    await page.goto('/');
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), chosen);
    const shot = page.locator('#pull-requests img:visible');
    await expect(shot).toHaveCount(1);
    await expect(shot).toHaveAttribute('src', new RegExp(`task-page-${chosen}`));
  });
}
```

- [ ] **Step 4: Implement.** Two images, shown by `data-theme`, never by `prefers-color-scheme`. The
      frame has a 10 px radius, a hairline and the registered shadow. Below 640 px, crop to 4:3 from
      the start corner so the text stays readable. The section id is `pull-requests`.
- [ ] **Step 5: Run the checks for every task and Playwright. Commit**
      `feat(marketing): show the real Task page`.

### Task 9: Pricing, questions and closing

**Files:**

- Modify: `apps/marketing/modules/home/components/{PricingTable,Faq,CallToAction}.vue`,
  `apps/marketing/config/content.ts`, `apps/marketing/nuxt.config.ts` (`icon.clientBundle.icons`),
  `apps/marketing/app/pages/{index,pricing}.vue`, both `marketing.json` files, the schema
- Delete: `apps/marketing/modules/home/components/{LogoCloud,FeatureGrid}.vue`, the `logos` and
  `features` keys
- Test: `apps/marketing/test/nuxt/components/{PricingTable,Faq,CallToAction}.spec.ts`,
  `apps/marketing/test/unit/content.test.ts`, `apps/marketing/test/e2e/pricing.spec.ts`

**Interfaces:**

- Consumes: `HomeStartLink` (Task 6), `InlineCode` (Task 5).
- Produces: `faqEntries` with the ids `write, key, code, pullRequests, npm`.

- [ ] **Step 1: Check three facts in the code** and write the file and line in the task report: what
      the model provider receives (`packages/core/agent`), that `observe` and `suggest` never write and
      run no check, and the conditions for `fix`. If a fact differs from the copy file, stop and
      report it. Do not reword the claim.
- [ ] **Step 2: Write the failing tests.** Pricing is one bordered block with the headings "Community"
      and "Managed cloud". It holds one `.btn-primary`. "Coming" is text, not a price. The discussion
      link goes to `links.discussions`. The questions render five closed `details`, and inline code
      renders as `code`, never as a backtick. The closing holds one action.
- [ ] **Step 3: Implement.** The pricing page shows the pricing block, the questions and the closing.
      Its `h1` is the pricing title; on the home the same title is an `h2`. Each FAQ `summary` is 44 px
      high or more. Replace the committed pricing screenshots.
- [ ] **Step 4: Run the checks for every task, `nuxt generate`, `check-output` and Playwright. Commit**
      `feat(marketing): rebuild pricing, questions and closing`.

---

## Pull request 5: the other pages

Title: `feat: restyle the other marketing pages`.

### Task 10: Contact, blog, changelog, legal and errors

**Files:**

- Modify: `apps/marketing/modules/contact/components/Channels.vue`,
  `apps/marketing/modules/blog/components/{BlogPost,PostCard}.vue`,
  `apps/marketing/modules/changelog/components/ChangelogEntry.vue`,
  `apps/marketing/modules/shared/components/{ErrorPage.vue,site/LegalPage.vue}`,
  `apps/marketing/app/pages/**`, `apps/marketing/content.config.ts`,
  `apps/marketing/content/en/blog/*.md`, `packages/ui/DESIGN.md`, `GLOSSARY.md`
- Test: `apps/marketing/test/nuxt/components/{BlogPostCard,Channels}.spec.ts`,
  `apps/marketing/test/unit/blog-content.test.ts`, `apps/marketing/test/e2e/type-size.spec.ts`

- [ ] **Step 1: Write the failing tests.** The channels are, in order, discussions, issues, email and
      security. A blog card shows "Code Zero contributors" and no initials. Browser: on each route of
      the sitemap, no visible text node has a computed size under 16 px, except inside `pre`, `code`
      or a diff line.
- [ ] **Step 2: Implement.** Remove `authorInitials` from the schema, the posts and the components.
      Lists use hairlines, not a row of cards. Error pages keep their copy.
- [ ] **Step 3: Update the contracts.** In `DESIGN.md` delete the 14 px exception (two lines under
      Density), change "for the hero task log" to "for the hero diff", and remove a shortcut that no
      page uses. In `GLOSSARY.md`:
  - Plan: "the commercial offer an Organization is on. Community is the only Plan today." Correct the
    row in the concept map.
  - New entry **Verdict**: "the judgement of the agent on one finding: `accepted`, `rejected` or
    `inconclusive`." Never: score, result, approval.
  - Open question 4 now says that no Team Plan exists. Delete open question 6.
- [ ] **Step 4: Bring `main` in again if #111 merged after Task 1.** Remove the `/legal/` exclusion of
      Task 2. If #111 is still open, keep the exclusion and name it in the pull request.
- [ ] **Step 5: Run the checks for every task and Playwright. Commit**
      `feat(marketing): restyle contact, blog, changelog and legal`.

### Task 11: The share image

**Files:**

- Create: `apps/marketing/scripts/render-share-image.ts`, `apps/marketing/public/og-image.png`
- Delete: `apps/marketing/public/og-image.svg`
- Modify: `apps/marketing/app/app.vue`, `apps/marketing/package.json`
  (`"share-image": "node scripts/render-share-image.ts"`), `apps/marketing/nuxt.config.ts` (comment)
- Test: `apps/marketing/test/e2e/share-image.spec.ts`

- [ ] **Step 1: Write the failing test.** On `/` and `/it/pricing`, `og:image` is an absolute URL that
      ends in `/og-image.png`. The file answers 200 with `image/png` and is 1200 by 630 px.
      `og:image:width`, `og:image:height` and `og:image:alt` are set.
- [ ] **Step 2: Implement.** The script renders the logo, the headline and one accepted claim with the
      site tokens and fonts in Playwright Chromium. No text is under 28 px.
- [ ] **Step 3: Look at the image** at 1200 px and at 400 px wide.
- [ ] **Step 4: Run the checks for every task and Playwright. Commit**
      `feat(marketing): ship the share image as PNG`.

---

## Pull request 6: the install steps

Title: `feat: add the install steps to the marketing home`. **It does not merge without Task 14.**

### Task 12: Command block with a copy button

**Files:**

- Create: `apps/marketing/modules/home/components/CopyCommand.vue`
- Modify: both `marketing.json` files, the schema
- Test: `apps/marketing/test/nuxt/components/CopyCommand.spec.ts`

**Interfaces:**

- Produces: `<HomeCopyCommand :command="string" :step="number" />`.

- [ ] **Step 1: Write the failing tests.** Stub `navigator.clipboard` and use fake timers.
  - A click writes the exact `command`, with its line breaks. The button says "Copied" and a
    `role="status"` element announces it. After 1600 ms the button says "Copy".
  - A second click at 1000 ms keeps "Copied" until 2600 ms.
  - If `writeText` rejects, the button says "Select and copy", and the selection holds the command.
  - If `navigator.clipboard` is `undefined`, the result is the same and nothing throws.
  - Unmounting before 1600 ms leaves no timer.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The state is `'idle' | 'copied' | 'refused'`. The button holds the visible
      word and `copy.step` as visually hidden text, so its name is "Copy the commands of step 1". The
      code is 14 px, scrolls inside its box, and the box takes keyboard focus. The button never covers
      the code.
- [ ] **Step 4: Run the tests again, then the checks for every task. Commit**
      `feat(marketing): add a command block with a copy button`.

### Task 13: The steps section and the guides

**Files:**

- Create: `apps/marketing/modules/home/components/Install.vue`
- Modify: `apps/marketing/config/content.ts`, `apps/marketing/modules/home/components/StartLink.vue`,
  `apps/marketing/modules/shared/utils/site.ts` (`links.modelProviders`:
  `https://docs.code-zero.dev/guide/configuration`), `apps/marketing/app/pages/index.vue`, both
  `marketing.json` files, the schema, `README.md`, `apps/docs/content/1.guide/3.installation.md`
- Test: `apps/marketing/test/nuxt/components/{Install,StartLink}.spec.ts`,
  `apps/marketing/test/unit/content.test.ts`, `apps/marketing/test/e2e/install.spec.ts`

**Interfaces:**

- Consumes: `HomeCopyCommand` (Task 12).
- Produces: `installSteps: readonly { id: 'get' | 'key' | 'run'; command: string }[]`.

The commands to try first. Task 14 decides the final ones:

```bash
# get
git clone https://github.com/wolfstar-project/code-zero.git ~/code-zero
cd ~/code-zero && mise install && aube ci
aube run build --filter=@code-zero/cli
# key
cp .env.example .env
# then set OPENAI_API_KEY in .env
cz="$HOME/code-zero"
alias zero="node --env-file=$cz/.env $cz/packages/cli/dist/index.js"
# run
cd ~/your-repository
zero review --proactive
```

- [ ] **Step 1: Write the failing tests.** The section has the id `install`, an `ol` with three items
      and one command block each. `HomeStartLink` leads to `/#install`, and to `/it/#install` in
      Italian. Browser:

```ts
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`Italian pricing leads to the steps, motion ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/it/pricing');
    await page.getByRole('link', { name: 'Fai la tua prima revisione' }).first().click();
    await expect(page).toHaveURL(/\/it\/?#install$/);
    const heading = page.locator('#install h2');
    await expect(heading).toBeInViewport();
    const header = await page.locator('header').boundingBox();
    await expect
      .poll(async () => (await heading.boundingBox())?.y)
      .toBeGreaterThan(header?.height ?? 0);
  });
}
```

- [ ] **Step 2: Implement.** The section comes directly after the hero. Steps on the start side, facts
      as a `dl` on the end side. With reduced motion the page jumps and does not scroll smoothly.
- [ ] **Step 3: Update the guides.** `README.md` and the installation guide get "Review another
      repository" with the same commands. Correct "`observe` runs no model" in `README.md`: a Task can
      be created without a credential, but its review finds nothing useful.
- [ ] **Step 4: Run the checks for every task, `nuxt generate`, `check-output` and Playwright. Commit**
      `feat(marketing): add the install steps`.

### Task 14: Run the steps in a clean environment

The controller does this task. A subagent never sees the key.

- [ ] **Step 1: Without the key.** Start a `debian:bookworm` container with only Git, curl, a C
      toolchain if the install needs one, and mise. Type the commands of the page in an interactive
      `bash`, from the first line. Two things may fail: `aube` after `mise install` if mise is not
      active in the shell, and `node` outside the clone. If a command fails, fix the command on the
      page and in both guides, then start again in a new container.
- [ ] **Step 2: Ask the owner for the OpenAI key** through the private prompt, as a file. Mount the file
      read-only. Write `.env` inside the container without printing it.
- [ ] **Step 3: Make a small invented repository** that holds the example of the hero as an uncommitted
      change. No code of the owner goes to the provider.
- [ ] **Step 4: Run `zero review --proactive`.** Expected: exit 0, at least one finding with a verdict,
      and `git status` and file hashes identical before and after.
- [ ] **Step 5: Search the saved output for the key** before it leaves the container. Expected: no
      match. Delete the container and the key file.
- [ ] **Step 6: Compare each printed command with `config/content.ts`.** They are identical. Put the
      commands, the versions, the duration and the output in the pull request.

### Task 15: Final proof

**Files:**

- Create: `apps/marketing/test/e2e/pages.spec.ts`
- Modify: `apps/marketing/README.md`

- [ ] **Step 1: Write the page matrix.** Every page, in both locales, at 1440, 390 and 320 px, light
      and dark: no horizontal scroll, no console error, one `h1`, and every visible button is 44 px
      high or more. Save one screenshot of each page to `test-results/`, never as a committed
      expectation.
- [ ] **Step 2: Look at the screenshots** of the home, pricing and contact pages. Fix what is wrong.
- [ ] **Step 3: Measure.** Serve the baseline of Task 1 and the new build with the same static server.
      Run Lighthouse (mobile preset) five times on each home, in alternation. Report the median LCP,
      CLS and total blocking time, and the LCP element. If a number is worse, fix it before the pull
      request. The LCP element is text.
- [ ] **Step 4: Rewrite `apps/marketing/README.md`** for the new structure: the home sections, the
      output check, how to capture the Task page and the share image.
- [ ] **Step 5: Run the full set**: `aube run check:repo`, `lint:ci`, `typecheck`, `aube test`, the
      marketing `build`, and Playwright for marketing. Commit `test(marketing): check every page`.

---

## Seen, not in this plan

- A hydration mismatch when `/` opens with an Italian locale cookie. It exists on the live site.
- The `cd` workflow for the Dashboard image fails.
- The Italian Dashboard translates the verdicts ("accettato"). The site does not, as the spec asks.
- `redesign` merges into `main` later, on the owner's decision. The live site changes only then.
