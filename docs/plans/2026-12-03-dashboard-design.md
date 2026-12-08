# Dashboard: design

Date: 2026-12-03. Spec 2 of 4 in the frontend redesign. It builds on spec 1,
[Identity and design system](2026-12-01-identity-and-design-system-design.md).

## Intent

The Dashboard (`apps/web`) looks generic, its flows are incomplete and its copy is weak. Spec 1
gave it the Instrument identity and the `Cz*` component layer. This spec gives it a new structure,
new flows and new copy.

A Member opens the Dashboard to clear what waits for them, then to watch what the agent does. The
home answers both in one screen: the Tasks that need the Member come first, the live view of every
Task stays below.

## Goals

- The home is the Inbox: the Tasks in state `needs-human` (label `needs you`) come first.
- An owner or admin decides Approve or Reject from the Task page without opening GitHub.
- A new Organization reaches its first Task without a blocking wizard.
- Every page uses the `Cz*` components and the glossary terms.
- The phone layout from pull request #83 keeps working on every new page.

## Non-goals

- No billing code. The Billing section exists only on the development server.
- No new Task state or Mode.
- No change to the marketing site or the docs (specs 3 and 4).
- No new authentication method. Sign-in, sign-up and two-factor pages get the new layout and
  copy only.

## Anti-goals

The redesign fails if one of these is true, even when everything works.

- The home shows less data than today. Today it shows 12 or more Task rows on a 1440 × 900 screen.
- It looks generated: identical cards, violet gradients, emoji icons, decorative motion.
- A Member can record an Approval through the UI that the server would refuse, or the reverse.
- A screen claims a capability that does not exist (billing, a Forge other than GitHub in the UI).
- A Member sees or decides a Task of an Organization they do not belong to.
- A screen shows a placeholder for data the runtime does not record.

## Constraints

- Spec 1 constraints stay: Nuxt 4, UnoCSS through `defineCodeZeroUno`, `@nuxtjs/i18n`, Lucide
  icons, logical properties, Oxlint, Oxfmt, Knip clean.
- `packages/ui` stays presentation only. Dashboard-specific components live in `apps/web/modules`.
- Copy lives in `packages/i18n` (`locales/<locale>/*.json`), English and Italian.
- `GLOSSARY.md` names every concept. "Control Plane" disappears from the UI.
- `packages/api` changes are allowed where this spec names them. Each one keeps the audit trail:
  a refusal is audited like a grant.
- The live view keeps the existing event stream (`server/api/events.get.ts`,
  `useLiveOverview`).

## Approaches

| Approach                          | Trade-off                                                                   | Result |
| --------------------------------- | --------------------------------------------------------------------------- | ------ |
| Prototype first, then stacked PRs | One extra round before code. Direction is settled on screens, not in review | Picked |
| Stacked PRs without a prototype   | Faster start. Direction is corrected after code exists                      | No     |
| New page tree, one switch-over PR | No mixed old and new state. One very large review at the end                | No     |

Prototype, round 1: <https://drop.vitehub.dev/d/5x7n3mcd0ja3/code-zero-dashboard-r1>. The owner
picked `Inbox · strip above table`, `Task detail · two columns, decision bar` and
`Empty Inbox · checklist`. Rejected: `Inbox · inline decisions` (9 rows, under the density
floor), `Inbox · list drives inspector` (fewer columns), `Task detail · one finding at a time`,
`Task detail · review summary`, `Empty Inbox · current step only`.

## Decisions by the owner

1. **Home.** The Inbox strip sits above the table of all Tasks. The inspector stays on the right.
2. **Task page.** Each Task has a page at `/tasks/<id>`. Above the fold: Findings with their
   verdict, the proposed fix as a diff, the Checks with `pass` or `fail`, and the Task log.
3. **Onboarding.** A checklist of three steps lives inside the empty Inbox: install the GitHub
   App, choose repositories, wait for the first Task. The rest of the Dashboard stays usable.
4. **Navigation.** The sidebar holds Inbox, Tasks, Repositories and Audit log. At its foot sit
   Organization and the user's avatar.
5. **Tasks page.** A full Task history with filters for repository, state and date.
6. **Billing.** Development server only, like `/_design`. Production has no Billing entry.
7. **Approvals.** Only the owner and admin roles decide. A `member` sees the controls disabled,
   with the reason.
8. **Build order.** A clickable prototype first, then stacked pull requests into `redesign`.
9. **Task data first.** The runtime and the API start to record the data the Task page shows
   (see [Task data](#task-data)). The UI pull requests come after and show real data only.
10. **Access per Organization.** Task reads and the event stream require an authenticated
    principal. A session gets only the Tasks of the active Organization (see [Access](#access)).
11. **An Approval is final.** The server refuses a second decision on a Task and audits the
    refusal. The UI shows who decided and when.

Spec 1 decisions that apply here: the avatar opens a menu upward with the organization switcher
and a link to user settings; user settings open as a full-screen overlay with one URL per section,
and Esc closes it; the queue is a dense table with state labels.

## Design

### Shell

- Sidebar, 208 px, collapsible to 64 px as today. Entries: Inbox with the amber count of Tasks
  that need the Member, Tasks with the total, Repositories with the total, Audit log.
- Foot: Organization (with the current organization name), then the avatar row (name, role and
  organization). The avatar row opens a `CzMenu` upward: organization switcher, User settings,
  theme, language, Sign out.
- Top bar per page: title, then page actions. The live indicator (`Live` with a dot, or `Stale`)
  appears on pages fed by the event stream.
- Keyboard: the existing `g` shortcuts stay and gain `g i` (Inbox), `g t` (Tasks), `g r`
  (Repositories), `g l` (Audit log). `?` opens the shortcuts dialog.
- Phone: the sidebar becomes the existing drawer. Tables collapse to one line per row with the
  state label, the repository and the age.

### Inbox (home, `/`)

- **Strip.** A bordered block with the `needs you` label, the count and "oldest first". One
  36 px row per waiting Task: id, repository, pull request number and title, the one-line summary,
  the Check result, the age and a `Review` button. The button selects the Task in the inspector.
- **All Tasks.** The dense table below the strip: id, repository, pull request, Mode, state label,
  Findings count, Check result, updated. A filter field (`/` focuses it). Rows show the 20 most
  recent Tasks and end with a link to the Tasks page.
- **Inspector.** On the right, 320 px. The selected Task: state, title, repository and pull
  request, Mode, a facts grid (created, attempts, tokens, verified), the summary, the Findings
  with severity and verdict, the Checks, the last log lines. The foot holds the comment field,
  Reject and Approve, and `Open Task page`.
- **Header facts.** Running and queued counts, tokens and spend today, `New task`.
- **Empty states.** No Task needs the Member: the strip says so in one line and stays one row
  tall. No Task at all: the onboarding checklist replaces the strip (below).

### Task page (`/tasks/<id>`)

- Breadcrumb `Tasks › <id>` and the live indicator. Title, state label, then one line of facts:
  id, repository, pull request with author, Mode, attempts, tokens, updated, `View on GitHub`.
- **Left column (wide).** Findings: one row each with severity, title, file and line, verdict.
  Selecting a Finding scrolls the diff to its hunk. Below, the proposed fix: one `CzDiff` per file
  with its counts. A Finding without a change says so in a dashed note.
- **Right column.** Checks: kind, command, `pass` or `fail`, duration. Task log: time, step,
  message.
- **Decision bar.** Fixed to the bottom of the page while the Task is `needs you`. It restates the
  result in one line ("2 Findings accepted, 1 inconclusive. 3 of 3 Checks pass."), says the
  decision goes to the Audit log with the Member's name, and holds the comment field, Reject and
  Approve. For a `member` the buttons are disabled and the bar says that owners and admins decide.
- After a decision the bar shows the recorded Approval: decision, Member, time and comment. There
  is no undo and no change of decision.
- The Dashboard reads the role from the Member record of the active Organization (the session
  carries only `activeOrganizationId`) and disables the controls for a `member`.

### Tasks (`/tasks`)

- The full history in the same table as the home, with filters: repository, state, date range,
  Mode. The filters live in the URL query, so a filtered view can be shared.
- Pagination by cursor, 50 rows per page.

### Repositories (`/repositories`)

- One row per repository connected through an Installation: name, Mode, last Task, Tasks this
  week, status of the Installation.
- Actions per row: change Mode (`observe`, `suggest`), remove. `Choose repositories` opens the
  existing selection from the Installation.
- Source: `organizationRepositories.*`, the per-Organization store. Each chosen repository already
  has a Mode (`organization_repository.mode`, default `observe`, set by `select`). The API gains a
  procedure to change it, for owners and admins. _Agent's call:_ the app-admin allow-list `repositories.*` stays where it is,
  under Organization › Deployment.
- Empty state: links to the onboarding checklist step.

### Audit log (`/audit`)

- The current page in the new table. Columns: time, actor, action, target, outcome. Filters by
  actor and action run on the server: `audit.list` gains optional `actor` and `action` inputs.
  It keeps the admin gate it has today.

### Organization (`/organization/<section>`)

- Sections: General (name, slug), Members (list, roles, invitations), Installations (GitHub App,
  status, repositories it grants), Deployment (today's Settings page: execution, services,
  limits; admin only).
- Billing appears as a section on the development server only.

### User settings (overlay, `/settings/<section>`)

- A full-screen `CzScreenOverlay` over the current page. Esc and the close button return to it.
- Sections: Profile, Security (password, two-factor), Sessions, Preferences (theme, language).

### Onboarding

- The checklist from the prototype: "Nothing needs you yet. Set up <organization> in 3 steps.",
  a done count, then the three steps with their state (done, current, waiting).
- Step 1, Install the GitHub App, uses the existing `installations.start` and
  `installations.complete` flow.
- Step 2, Choose repositories, uses `organizationRepositories.select`. New repositories start in
  Mode `observe`.
- Step 3, Wait for the first Task, explains that Tasks start once a runner is connected, with a
  link to the docs. It does not promise that a Task will appear: on the managed cloud the webhook
  runs no Task until the runtime gives it a checkout.
- The steps derive from data (an Installation exists, a repository is chosen, a Task of the
  Organization exists), so the checklist needs no stored progress.
- A `member` sees the steps read-only, with "Ask an owner or admin to install the GitHub App".
  The server already requires owner or admin for both steps.
- A deployment without the installation service (self-hosted, `installations.*` reports it
  unavailable) shows one step instead: connect a repository through the CLI or the
  configuration, with a link to the docs page. _Agent's call._

### Task data

The runtime, `packages/core/shared`, `packages/api` and `packages/database` record what the Task
page shows. The type shapes are left to the builder, under `ts-design-patterns` (tagged unions,
parse at the boundary).

1. **Pull request.** Number, title, author and URL, captured when the Task is created from a
   webhook. A Task from an issue records the issue instead. A Task created through the CLI
   records its Mode only, with no pull request.
2. **Findings.** Every Finding the review produced, not one. Each keeps its verdict and gains the
   file and line range it refers to. This changes the agent loop: the model returns a list, and
   the validation policy judges each item.
3. **Proposed fix.** The base content of each changed file, or a unified diff, so `CzDiff` can show
   context, added and removed lines.
4. **Checks.** The Check kind from the configuration (test, lint, typecheck, build) next to the
   command, and `pass` or `fail` derived from the exit code.
5. **Mode.** Recorded when the Task is created, so queued and running Tasks show it.
6. **Organization.** Every Task records the Organization it belongs to, or none (see Access).

Stored Tasks from before this change keep working: missing fields read as absent, and the UI
hides a section that has no data instead of showing a placeholder.

### Access

- `tasks.list`, `tasks.get`, `dashboard.overview` and the event stream require an authenticated
  principal. An organization API key is refused.
- A session gets only the Tasks of its active Organization. The session of an app administrator
  also gets the Tasks with no Organization.
- An operator token is an app-administrator credential. It reads every Task, in every
  Organization and with no Organization, and it decides Approvals, as today.
- The GitHub webhook resolves the Organization from the Installation and records it on the Task.
  It creates Tasks only for repositories the Organization chose. _Agent's call:_ how the runner
  obtains a checkout for that repository follows the current runtime; a self-hosted single
  checkout (`CODE_ZERO_CHECKOUT_PATH`) keeps working.
- A Task with no Organization (self-hosted, CLI) is visible to and decided by app administrators
  only (an app administrator's session or an operator token), the same gate `audit.list` uses. A
  self-hosted Member who is not an app administrator sees no Task.
- Every refusal is audited with `useLogger().audit.deny`.

### API changes

1. `approvals.decide` refuses a Member whose role in the Task's Organization is not `owner` or
   `admin`, and refuses any decision on a Task that already has one. Both refusals are audited.
2. `tasks.list` gains optional filters (repository, state, Mode, date range) and a cursor, on the
   pattern of `audit.list`.
3. `audit.list` gains optional `actor` and `action` filters.
4. `organizationRepositories` gains a procedure to change the Mode a repository already has.
5. The reads in [Access](#access) gain the principal and Organization checks.

### Copy

- New copy follows the glossary and Simplified Technical English for UI strings.
- Removed: "Control Plane", "operator", "board" as names for the Dashboard or the home.
- English and Italian ship together.

## Build order

Stacked pull requests into `redesign`, each with before and after screenshots:

1. Access: principal and Organization checks on Task reads and the stream, Organization on webhook
   Tasks, the `approvals.decide` role check and final decision. This one fixes a data exposure, so
   it goes first.
2. Task data: pull request, Findings list with locations, diff base, Check kind, Mode at creation.
3. API: `tasks.list` filters and cursor, `audit.list` filters, Mode per Organization repository.
4. Shell: sidebar, avatar menu, user settings overlay, routes.
5. Inbox home: strip, table, inspector, empty states.
6. Task page.
7. Tasks page, Audit log, Repositories.
8. Organization (general, members, installations, deployment). Billing on the development server.
9. Onboarding checklist.

Plan 2B starts with a pull request that connects the installation service in apps/web.

Each pull request adopts the `Cz*` components for what it touches and deletes the old shortcuts
(`btn`, `input-field`, `chip`) that no page still uses.

## Left to the builder

- Component names and the split between `modules/*` folders.
- The exact query parameter names for the Tasks filters.
- Whether the inspector and the Task page share one component for Findings and Checks.
- Exact widths, provided the home keeps 12 or more Task rows at 1440 × 900.
- The storage shape of the new Task data and its migration.

## Builder check

A fresh reviewer read this document against the code before approval. It found that the Task page
needed data the runtime did not record and that Task reads were not scoped to an Organization.
The owner decided decisions 9 to 11 from those findings. The agent's own calls are marked
_Agent's call_ above.
