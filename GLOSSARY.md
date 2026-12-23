# Glossary

Canonical vocabulary for Code Zero. Every user-visible string, public API name, doc heading and
route segment uses these terms and no synonyms.

Recovered on 2026-12-01 from the locale files, the oRPC router, the CLI, the database schema and
`docs/`. No earlier glossary existed.

## Map

| Term           | Where it lives                                   | Owner                | Relates to                          | Customer word  |
| -------------- | ------------------------------------------------ | -------------------- | ----------------------------------- | -------------- |
| Task           | `tasks` router, `TaskState`, ids `cz_…`          | `core/shared`, `api` | Repository 1:N Task                 | "task"         |
| Inbox          | Dashboard home (planned)                         | `apps/web`           | The Tasks in state `needs-human`    | "Inbox"        |
| needs you      | Label of the stored state `needs-human`          | `i18n`               | One value of the Task status        | "needs you"    |
| Approval       | `approvals.decide`, `ApprovalDecision`           | `api`                | Task 1:1 Approval                   | "decision"     |
| Finding        | `Finding`, `ModelFinding`                        | `core/shared`        | Task 1:N Finding                    | "finding"      |
| Verdict        | `Verdict`                                        | `core/shared`        | Finding 1:1 Verdict                 | "verdict"      |
| Check          | `CheckResult`, `CheckKind`                       | `core/shared`        | Task 1:N Check                      | "check"        |
| Evidence       | `EvidenceBundle`                                 | `core/shared`        | Task 1:1 Evidence, holds the Checks | "evidence"     |
| Mode           | `RunMode`, `repository.mode`                     | `core/shared`        | One per Repository and per Task     | "mode"         |
| Repository     | `repositories` router, `organization_repository` | `api`, `database`    | Organization 1:N Repository         | "repository"   |
| Pull request   | `ChangeRequestRef`                               | `forge`              | Repository 1:N Pull request         | "pull request" |
| Task subject   | `TaskSubject`, `DashboardTask.subject`           | `api`                | Task 1:0..1 Task subject            | (see Note)     |
| Installation   | `installations` router, `forge_installation`     | `api`, `database`    | Organization 1:N Installation       | "installation" |
| Forge          | `ForgeKind`, `packages/forge`                    | `forge`              | Installation N:1 Forge              | "provider"     |
| Organization   | `organization` table                             | `auth`, `database`   | Organization 1:N Member             | "organization" |
| Member         | roles `owner`, `admin`, `member`                 | `auth`               | Organization 1:N Member             | "member"       |
| Invitation     | `invitation` and `invite` tables                 | `auth`, `database`   | Organization 1:N Invitation         | "invitation"   |
| Runner         | `packages/core/runner`, `RunnerPool`             | `core/runner`        | Runner 1:N Sandbox                  | "runner"       |
| Sandbox        | sandbox providers                                | `core/runner`        | Sandbox 1:1 Lease                   | "sandbox"      |
| Lease          | `RunnerPool` leases                              | `core/runner`        | Task 1:N Lease                      | "lease"        |
| Model provider | `ModelProvider`, `ModelProviderKind`             | `core/models`        | Task N:1 Model provider             | "provider"     |
| Dashboard      | `apps/web`                                       | `apps/web`           | Hosts the API of the control plane  | "dashboard"    |
| Audit log      | `audit` router, `/audit-logs`                    | `api`                | Organization 1:N entry              | "audit log"    |
| Plan           | Community                                        | `apps/marketing`     | Organization N:1 Plan               | "plan"         |
| Edition        | `Edition`: `self-hosted`, `cloud`                | `core/config`        | One per deployment                  | "edition"      |

Collisions

- "provider": Forge, Model provider, sandbox provider and SSO provider all surface here. Always
  write the qualifier.
- "task" and "run": one concept under two words on the same screens. Resolved below: Task.
- "plan": the commercial Plan and the agent's plan for a Task (`TaskResult.plan`).
- "issue": a GitHub issue that triggers a Task, and a settings validation error.

## Terms

### Task

**Is:** one unit of work the agent performs on one pull request or issue, from queue to result.
**Use for:** the Dashboard object, `tasks` procedures, `/tasks` routes, `Task*` types, docs headings.
**Never:** run (as a noun for this), job, execution, session.
**Casing:** `Task` in headings, `task` in prose, identifiers and URLs.
**Note:** "run" stays as a verb ("run a task") and in the frozen names `zero run`, `RunMode` and
`RunOutcome`. An `attempt` is one try inside a Task and is not a second name for it.

### Inbox

**Is:** the list of Tasks that wait for a decision from the signed-in Member.
**Use for:** the Dashboard home and its navigation entry.
**Never:** decision queue, approval queue, control plane.
**Casing:** `Inbox`.

### needs you

**Is:** the label of the Task status `needs-human`: the Task stopped and a Member must decide.
**Use for:** the state label in the Dashboard and in docs prose about the Dashboard.
**Never:** needs human (as a label), awaiting approval, waiting on you, action required.
**Casing:** lowercase, `needs you`.
**Note:** the stored value stays `needs-human`. API docs show the stored value.

### Approval

**Is:** the recorded decision of a Member on a Task that needs one: `approved` or `rejected`.
**Use for:** `approvals` procedures, the audit action `approval.decide`, the decision controls.
**Never:** sign-off, review (that is the forge's pull request review), verdict.
**Casing:** `Approval` in headings, `approval` elsewhere. The buttons say `Approve` and `Reject`.
**Note:** `Verdict` is a different type: the agent's own judgement of a Finding.

### Finding

**Is:** one problem the agent identified in a pull request, with its severity and location.
**Use for:** the Dashboard, the docs, `Finding` types.
**Never:** issue, problem (as the name of the concept), defect, bug, alert.
**Casing:** `Finding` in headings, `finding` elsewhere.
**Note:** "problem" stays as an everyday word in the tagline.

### Verdict

**Is:** the judgement of the agent on one finding: `accepted`, `rejected` or `inconclusive`.
**Use for:** the `Verdict` type, the `verdict` field, the Task page and the marketing example.
**Never:** score, result, approval.
**Casing:** `Verdict` for the type, `verdict` in prose. Values are lowercase and never translated.
**Note:** the agent gives it. A Member who clicks `Approve` or `Reject` records an Approval, which
is a decision on a Task and not a Verdict.

### Check

**Is:** one command of the repository that the agent runs to verify a change, with its result.
**Use for:** test, lint and type check results shown as proof.
**Never:** test (for the general concept), validation, verification step.
**Casing:** `Check`, `check`.

### Evidence

**Is:** the Checks, the diff and the logs that prove what a Task found or changed.
**Use for:** the proof shown before an Approval, `EvidenceBundle`.
**Never:** proof (as the name of the object), artifacts, report.
**Casing:** `Evidence`, `evidence`. No plural.

### Mode

**Is:** how much a Task may do: `observe`, `suggest`, `fix` or `autonomous`.
**Use for:** the repository setting and the Task attribute.
**Never:** level, policy (policy is the whole repository configuration), tier.
**Casing:** `Mode`, `mode`. Values are lowercase and never translated.
**Note:** `verify` is not a Mode. Verification is a step inside a Task.

### Repository

**Is:** a code repository on a Forge that an Organization selected for Code Zero.
**Use for:** all customer surfaces.
**Never:** repo (in prose and UI), project.
**Casing:** `Repository`, `repository`. `RepoRef` stays as an internal type name.

### Pull request

**Is:** the proposed change on a Forge that a Task reads or opens.
**Use for:** all customer surfaces, for every Forge.
**Never:** PR (in UI and headings), merge request, change request (in prose and UI).
**Casing:** `pull request`.
**Note:** `ChangeRequestRef` is the provider-neutral exported type. It keeps its name.

### Task subject

**Is:** the pull request or GitHub issue a Task works on, recorded when the Task is created.
**Use for:** the `TaskSubject` type and the `subject` field of a Task.
**Never:** target, source, origin, context (as names for this).
**Casing:** `TaskSubject` for the type, `subject` for the field.
**Note:** a Task created through `tasks.create` has none. Customer surfaces name the kind itself:
"pull request" or "issue". `source` stays the frozen evidence label (`EvidenceBundle.source`),
and `trigger` (`ReviewTrigger`) says what started the Task, not what it works on.

### Installation

**Is:** the grant an Organization gives Code Zero on a Forge, for example a GitHub App installation.
**Use for:** `installations` procedures, the onboarding flow.
**Never:** connection (in UI), integration, link.
**Casing:** `Installation`, `installation`.

### Forge

**Is:** a code host: GitHub, GitLab, Gitea, Forgejo, Bitbucket Cloud or Azure DevOps.
**Use for:** package and type names in `packages/forge`.
**Never:** VCS, SCM, git host.
**Casing:** `Forge`, `forge`.
**Note:** customer surfaces say "source-control provider" today. See Open questions.

### Organization

**Is:** the tenant: the group that owns Repositories, Installations, Members and a Plan.
**Use for:** all surfaces.
**Never:** org (in prose and UI), workspace, team, organisation, account.
**Casing:** `Organization`, `organization`. American spelling.

### Member

**Is:** a person who belongs to an Organization, with the role `owner`, `admin` or `member`.
**Use for:** the people list, roles, the signed-in person inside an Organization.
**Never:** user (for a person inside an Organization), seat, collaborator.
**Casing:** `Member`, `member`.

### Invitation

**Is:** an offer to a person to join an Organization.
**Use for:** all customer surfaces. The verb is "invite".
**Never:** invite (as a noun in UI and docs).
**Casing:** `Invitation`, `invitation`.

### Runner

**Is:** the boundary that executes repository commands and changes a checkout.
**Use for:** `packages/core/runner`, the runner metrics, the architecture docs.
**Never:** worker, executor, agent (for this boundary).
**Casing:** `Runner`, `runner`.

### Sandbox

**Is:** an isolated environment a Runner uses for one Lease.
**Never:** container (unless the isolation kind is meant), VM, environment.
**Casing:** `Sandbox`, `sandbox`.

### Lease

**Is:** the time-limited right of a Task to use one Sandbox.
**Never:** reservation, session, slot.
**Casing:** `Lease`, `lease`.

### Model provider

**Is:** the service that serves the language model a Task calls.
**Never:** AI provider, LLM vendor, provider (without the qualifier).
**Casing:** `Model provider`, `model provider`.

### Dashboard

**Is:** the web product in `apps/web` where Members watch and decide on Tasks.
**Use for:** the product name on every customer surface and the commit scope `dashboard`.
**Never:** Control Plane (as the product name), console, operations console, board, app.
**Casing:** `Dashboard` as the product name, `dashboard` in prose.
**Note:** "control plane" stays as an architecture term for the API and its operations
(`ControlPlaneTaskStatus`). It is not shown to customers.

### Audit log

**Is:** the append-only record of actions taken through the API and through authentication.
**Never:** audit trail, activity, history, logs.
**Casing:** `Audit log`, `audit log`.

### Plan

**Is:** the commercial offer an Organization is on. Community is the only Plan today.
**Never:** tier, package, subscription (for the offer itself).
**Casing:** `Plan`, `plan`. Plan names are capitalised.

### Edition

**Is:** how a deployment is operated: `self-hosted` or `cloud`.
**Never:** hosted (as a name), managed, SaaS, on-prem.
**Casing:** `Edition`, `edition`. The cloud Edition is written "managed cloud" in prose.

## Banned

| Never                          | Use instead    | Why                                       |
| ------------------------------ | -------------- | ----------------------------------------- |
| Control Plane (product name)   | Dashboard      | Three names existed for one product       |
| operations console             | Dashboard      | Same                                      |
| awaiting approval              | needs you      | One state had three labels                |
| waiting on you                 | needs you      | Same                                      |
| org, organisation              | Organization   | One spelling                              |
| PR (UI and headings)           | pull request   | Abbreviation, and not every Forge uses it |
| AI provider                    | model provider | "provider" needs its qualifier            |
| tier                           | Plan           | Two words for the commercial offer        |
| powerful, seamless, effortless | (cut)          | Filler that claims nothing                |

`run`, `needs-human` and `control plane` are not banned as strings. They are frozen in the CLI,
in stored values and in exported types. The bans above cover prose and UI labels only.

## Open questions

Naming calls this file does not settle. Resolve one, fold the answer in, delete the entry.

1. **What do customers call a Forge?**
   Docs and marketing say "source-control provider". The new package and its types say `forge`.
   `packages/forge` replaces `packages/source-control`.
   - Keep "source-control provider" on customer surfaces and `forge` in code.
   - Move customer surfaces to "forge". Shorter, less familiar.
2. **"plan" has two meanings.**
   The commercial Plan and the agent's plan for a Task (`TaskResult.plan`, a published field).
   - Keep both and always write "task plan" for the second.
   - Rename the Task field. It breaks API clients.
3. **"issue" has two meanings.**
   A GitHub issue that triggers a Task (`ReviewTrigger: 'issue'`), and a settings validation
   error ("every issue below", `IssueList.vue`).
   - Call the settings errors "problems". `Problems.vue` already exists beside `IssueList.vue`.
   - Keep both and accept the overlap.
4. **No Team Plan exists.**
   "team" now means only the Better Auth team (`team_id` in the enrollment tables), which is not
   on a customer surface today.
5. **The metric `awaitingApproval`.**
   The API field is published under this name. The label becomes "needs you". Decide whether the
   field keeps its name.
6. **Two invitation tables.**
   `invitation` (Better Auth) and `invite` (enrollment). One customer word covers both today.
   Confirm that customers never need to tell them apart.
7. **The cardinalities in the map are not all verified.**
   Rows for Evidence, Lease, Sandbox, Approval, Verdict and Plan were read from type names, not from an
   enforced constraint. Check each against the schema and mark the enforced ones.
