# Marketing site design

Spec 3 of the frontend redesign. It builds on
[the identity spec](2026-12-01-identity-and-design-system-design.md) and `packages/ui/DESIGN.md`.
Product nouns follow `GLOSSARY.md`.

## Intent

When this work started, the marketing site described a product that does not exist. It sold Team and
Enterprise Plans, a trial, SSO and SCIM. Pull request #110 removed those claims from the live site.
The old layout stays: its main button leaves the site, and a maintainer who wants to try Code Zero
finds no command to run on the page.

The new site has one job: a maintainer runs a first read-only review on their own repository. Every
sentence on it is true on the day it ships.

## Goals

- The home shows how Code Zero judges a claim, then how to run it, in that order.
- A maintainer can copy the commands from the home and finish a review without another page.
- Pricing shows one Plan, Community, and says that the managed cloud is coming.
- Every page states only what works today, in English and in Italian.
- Body copy is 16 px or larger and controls are 44 px, on every page.

## Non-goals

- Publishing the command line on npm or the container image on GHCR. Both would shorten the install
  steps, and the page is built so the steps can shrink. They are separate work.
- A price, a date, a waiting list or a form for the managed cloud.
- New blog posts, customer logos, testimonials, analytics.
- The docs redesign (spec 4). This spec changes only the two docs passages listed below.

## Anti-goals

- The site claims a capability, a person, a customer or a contact route that does not exist.
- The illustrative example can be mistaken for a recorded run.
- Core Web Vitals get worse than the current home.
- The home reads like a template: a centred hero, a row of identical cards, gradients, icon tiles.

## Facts the copy depends on

Checked on 2026-12-23. The builder checks each one again in the pull request that uses it.

| Fact                                                                                                                                                                                                                                            | Consequence                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `@code-zero/cli` is not on npm. The npm package `code-zero` belongs to someone else.                                                                                                                                                            | Never print `npx code-zero` or `npm i code-zero`. The FAQ warns.        |
| An anonymous pull of the GHCR image answers 404.                                                                                                                                                                                                | Never offer `docker pull`.                                              |
| `aube run zero` reviews the folder it runs in, which is the Code Zero clone.                                                                                                                                                                    | The steps build the command line and call its file from another folder. |
| `zero review --proactive` reads uncommitted changes, not a pull request.                                                                                                                                                                        | The home says "your uncommitted changes".                               |
| Without a model provider key, a review ends with no useful finding.                                                                                                                                                                             | The key is a step, not a footnote.                                      |
| The default provider reads `OPENAI_API_KEY`. Another provider also needs `model.provider` in the reviewed repository.                                                                                                                           | The step names the OpenAI key and links to the other providers.         |
| `fix` edits only if `autofix.enabled` is true. It is false by default, and other conditions apply.                                                                                                                                              | The Modes table says "Only if your policy allows it".                   |
| `zero review` always uses `observe` and `zero fix` always uses `fix`. Only `zero run` and the Dashboard read the stored Mode.                                                                                                                   | The Modes text does not say that a file decides every command.          |
| The model provider receives the diff, the list of tracked files, and the output of failed checks when a fix fails. The API providers cannot ask for files. The opt-in Codex CLI provider runs in a read-only sandbox and can read files itself. | The question about code says so. The builder confirms the exact list.   |
| `observe` and `suggest` never write and run no repository checks. Today they behave the same.                                                                                                                                                   | One table row for both. No claim that `observe` runs tests.             |
| The verdicts are `accepted`, `rejected` and `inconclusive`.                                                                                                                                                                                     | The hero uses these three words.                                        |
| A self-hosted Dashboard runs webhook reviews against one checkout.                                                                                                                                                                              | The pull request section says "a repository", singular.                 |
| The managed cloud cannot run a Task after a pull request.                                                                                                                                                                                       | "Coming", with no trial and no date.                                    |
| `app.code-zero.dev` does not resolve.                                                                                                                                                                                                           | The site has no "Sign in" link.                                         |
| `hello@code-zero.dev` receives mail since 2026-12-23. Sending from it is not tested.                                                                                                                                                            | Contact lists the address. No contact form.                             |
| The repository has Issues and Discussions. Private vulnerability reporting is off.                                                                                                                                                              | Contact uses both. Security links to `SECURITY.md`.                     |

## Approaches

Four home directions were built as live prototypes with the same headline and the same example.

| Direction          | Idea                                              | Trade-off                                                  |
| ------------------ | ------------------------------------------------- | ---------------------------------------------------------- |
| Install steps      | The commands are the hero                         | Shortest path, but asks for work before showing any value  |
| Live log           | A review plays by itself                          | Shows activity. Says little about why to trust the result  |
| Evidence           | The document a Task leaves behind, with notes     | Honest and complete. A lot to read before the first action |
| **Three verdicts** | Pick one of three claims and see how it is judged | Shows what is different. Needs one click to show all of it |

**Picked by the owner on 2026-12-23:** three verdicts as the hero, with the install steps directly
below it. The hero shows that Code Zero also says "no" and "I cannot tell". The steps answer the next
question. This replaces the self-typing log that the identity spec planned for the hero.

## Home

Sections, in order. The page has one solid `ink` button per screen of height.

### 1. Hero: three verdicts

- Headline at the display step, left, over two lines: "Find the problem. Prove the fix."
- Right column: "Code Zero reads your change, tests each finding against your repository, and shows
  the evidence. It starts in `observe`, which never writes to your files."
- Primary action "Run your first review" moves to the install steps on the same page. Secondary
  action "Read the docs".
- Below, one bordered panel. Left: three claims about one change. Right: the file with its diff, the
  cited lines marked, then the verdict and its reason.

| Claim                                                  | Verdict        | Reason shown                                                                                                   |
| ------------------------------------------------------ | -------------- | -------------------------------------------------------------------------------------------------------------- |
| The refresh token is read before the null check.       | `accepted`     | `store.get` returns nothing for an unknown id. Line 115 reads `refreshToken` before line 116 checks `session`. |
| `refresh` is called without `await`.                   | `rejected`     | Line 117 awaits `refresh`. The claim does not match the code.                                                  |
| `refresh` retries forever when the server answers 503. | `inconclusive` | `refresh` comes from a package outside this checkout. The repository holds no evidence. A person has to look.  |

- The caption is always visible: "Illustrative example, not a real Task."
- The claims are tabs: arrow keys move, the selected tab has text weight and an ink edge, never
  colour alone. `accepted` uses `ok`, `rejected` uses `danger`, `inconclusive` uses `muted`. Nothing
  here is amber.
- All three panels are in the prerendered HTML, so a crawler reads them. Without JavaScript the
  first claim is shown.
- Changing the claim does not move the page: the panel keeps the height of its tallest answer.
- On a phone the claims stack above the file. The code scrolls inside its own box.

### 2. Install steps

Anchor `#install`. Three numbered steps, each with one command block and a copy button.

1. **Get Code Zero.** Clone the repository and build the command line.
2. **Add your OpenAI key.** Copy `.env.example`, set `OPENAI_API_KEY`, and define the `zero` alias.
   Only the model provider receives the key. A link explains how to use another model provider.
3. **Review your change.** In any repository with uncommitted changes, run
   `zero review --proactive`.

Beside the steps: what you need (Git, mise, an OpenAI key), what it reads (your
uncommitted changes and the list of tracked files), what it writes (nothing), the licence, and a link to the installation guide.

- The steps are data in `config/content.ts`, so they can shrink to one command later.
- The commands on the page are the exact commands that worked in a clean environment. The builder
  runs them there from the first `git clone` to a finished review, and puts the output in the pull
  request. If a command differs from the prototype, the page follows the run.
- That run needs a real model key, which the owner supplies through a private prompt. The install
  pull request does not merge without it. The key never enters a log, a commit or a screenshot.
- Command text is never translated. The copy button says "Copied" and announces it.

### 3. Modes

A table: Mode, writes files, what it does. Three rows: `observe` and `suggest` together, `fix`,
`autonomous`. `observe` is the default. `fix` writes only if the repository policy allows it. It
then runs the repository's own checks. If a check still fails, a person has to decide. The table
links to the safety guide for the full list of conditions.

### 4. Pull requests

Heading "For pull requests, run the Dashboard". One paragraph: host it with Postgres and connect a
repository. When a Task needs you, approve or reject it there. Below it, one framed screenshot of the real Task page with
fixture data, in light and in dark. This is the one element that uses the registered shadow. It loads
lazily, has fixed dimensions, and links to the deployment guide.

### 5. Pricing

One bordered block with two parts, not two equal cards.

- **Community.** "Free", Apache-2.0, self-hosted. All four Modes, the command line and the Dashboard,
  your own model provider and key, help on GitHub. Action: "Run your first review".
- **Managed cloud.** "Coming". "It is not ready, so there is no trial and no date. Tell us what you
  would need from it." Action: "Start a discussion", a bordered button to GitHub Discussions.

The managed cloud is not a Plan. It is an Edition that has no Plan yet.

### 6. Questions

Five entries: can it change my repository, do I need a model key, where does my code go, can it
review pull requests, is there an npm package. The last answer says that the npm package `code-zero`
is not ours.

### 7. Closing

One line and one action: "Try it on the change you have open".

The logo row and the feature grid are removed. Their true parts move to the Modes, the pull request
section and the questions.

## Other pages

- **Header.** Modes, Pricing, Blog, Docs, GitHub, then the locale and colour controls. No "Sign in".
- **Footer.** Same columns, with GitHub. Copy at 16 px.
- **Pricing.** The pricing block, the questions and the closing.
- **Contact.** Four routes: GitHub Discussions for questions and the managed cloud, GitHub Issues for
  bugs, `hello@code-zero.dev` for a question that should not be public, `SECURITY.md` for
  vulnerabilities. No form.
- **Blog.** The byline is "Code Zero contributors". The initials go, from the cards and from the
  frontmatter.
- **Changelog.** Restyled to the contract. The copy on `main` is already correct.
- **Legal.** The text changes in pull request #111, which the owner reads before it merges. This work
  only restyles the two pages.
- **Error pages.** Same copy, restyled to the contract.
- **Share image.** `og-image.svg` becomes a committed PNG, because social sites do not draw SVG. The
  text follows the new headline.
- **Page titles.** The home title becomes "Find the problem. Prove the fix." Descriptions use only
  facts from the table.

## Copy

- English and Italian ship together. Both live in `packages/i18n/locales/<locale>/marketing.json`.
- Mode values, verdicts, commands and code are never translated.
- Simplified Technical English: one idea per sentence, under 20 words, active voice.
- The banned words in `GLOSSARY.md` apply. "finding" and "evidence" are lowercase in prose.
- Unused marketing keys are deleted from both locales and from the schema.

## Changes outside the app

- `GLOSSARY.md`: the Plan entry becomes "Community is the only Plan today". Open questions 4 and 6
  are updated or closed. "Verdict" gets its own entry with the three values.
- `packages/ui/DESIGN.md`: the 14 px exception for marketing copy is deleted. The mono preload is for
  the hero diff, not for a task log.
- `README.md` and the installation guide in `apps/docs`: add how to review another repository.
- `README.md:125` says that `observe` runs no model. Correct it.
- `apps/marketing/README.md` follows the new structure.

## Constraints

- `apps/marketing` stays frontend only: prerendered, no session, no persistence, no runtime import.
- Shared components come from the `Cz*` layer in `packages/ui`. A component that only this site needs
  stays in the app.
- WCAG 2.2 AA in both schemes. No horizontal page scroll at 320 px.
- LCP, CLS and total blocking time on the home are no worse than `redesign` before this work,
  measured with Lighthouse on a local production build. LCP is text, not the screenshot.
- Work lands on `redesign` through pull requests. `redesign` merges into `main` once, on the owner's
  decision.

## Verification

- A script-free check of the prerendered HTML: no page contains a banned claim (Team, Enterprise,
  a trial on offer, SSO, SCIM, a sign-in link, an email address other than `hello@code-zero.dev`), in
  both locales.
- Component tests for the claims (keyboard and pointer) and the copy button, including a refused
  clipboard.
- Playwright at 1440, 390 and 320 px, light and dark: no overflow, one screenshot per page.
- Every internal link and anchor resolves in the build output.
- The install steps run in a clean environment, as described above.

## Left to the builder

- The split into pull requests, component names and file layout.
- Whether the claims use `CzTabs` or a small local component, as long as the behaviour above holds.
- Exact Italian wording, the FAQ answers within the facts, and the closing line.
- How the light and dark screenshots are produced, as long as they show the real page.

## Decided by the author

The owner can overrule each of these.

- `observe` and `suggest` share one row, because they behave the same today.
- Contact keeps the email address, below the two GitHub routes, because mail now arrives.
- Blog posts keep their subject and lose their invented authors.
- The share image becomes a PNG.
