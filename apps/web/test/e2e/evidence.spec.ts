import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { seedDashboard, type DashboardScenario } from './fixtures/dashboard.js';
import { seedSettings, type SettingsScenario } from './fixtures/settings.js';
import { mockAuthSession, test } from './test-utils.js';

/**
 * Screenshots for pull request evidence, written to `EVIDENCE_DIR` as `<route>-<width>.png`.
 *
 * Runs only when `EVIDENCE_DIR` is set. `EVIDENCE_ROUTES` is a comma list (default `/`) and
 * `EVIDENCE_SCENARIO` is `busy`, `empty`, `member` or `new` (default `busy`). `EVIDENCE_SCHEME=dark`
 * captures the dark scheme and adds a `-dark` suffix to the file names. The files never belong in
 * the repository: point `EVIDENCE_DIR` at the session scratchpad.
 *
 * `EVIDENCE_ONBOARDING=1` captures `/` with the `organizations` project, for the checklist of a
 * new Organization. `chosen` also answers one Installation and one chosen repository.
 *
 * The sign-in pages (`/login`, `/signup`, `/two-factor`, `/invite`) are captured signed out,
 * because a guest route rule sends a signed-in visitor away. `/invite?token=...` also answers the
 * Invitation lookup with a sign-up, so the form shows without an Invitation store.
 *
 * `EVIDENCE_SETTINGS` picks the deployment settings view, `cloud` (default) or `self-hosted`.
 *
 * Two projects run this spec, each against its own server (see `playwright.config.ts`). A route
 * is captured by exactly one of them, so a run never overwrites its own files:
 * - `chromium-headless-shell` (Organizations off): `/`, `/tasks/...`, `/audit` and the rest.
 * - `organizations` (Organizations and the installation service on): the routes in
 *   `ORGANIZATION_ROUTES`.
 * Capture every route in one go by running both, or pick one with `--project`:
 *   EVIDENCE_DIR=<dir> EVIDENCE_ROUTES=/,/audit aube exec playwright test \
 *     --project=chromium-headless-shell test/e2e/evidence.spec.ts
 *   EVIDENCE_DIR=<dir> EVIDENCE_ROUTES=/repositories aube exec playwright test \
 *     --project=organizations test/e2e/evidence.spec.ts
 */
/** The routes that need Organizations and the installation service on. */
const ORGANIZATION_ROUTES: ReadonlySet<string> = new Set([
  '/repositories',
  '/organization/general',
  '/organization/members',
  '/organization/installations',
]);
/** The routes of a visitor without a session. */
const SIGNED_OUT_PATHS: ReadonlySet<string> = new Set([
  '/login',
  '/signup',
  '/two-factor',
  '/invite',
]);
/** An Invitation that asks for every field of a new account. */
const INVITATION = {
  nextAction: 'SIGN_UP',
  requiredFields: ['email', 'name', 'password'],
  organizationName: 'Acme',
};
const onboarding = process.env.EVIDENCE_ONBOARDING;
/** An Organization that installed the GitHub App and chose one repository. */
const CHOSEN_ANSWERS = {
  'installations.list': [
    {
      id: 'inst-acme',
      provider: 'github',
      externalId: '100',
      accountLogin: 'acme',
      accountType: 'Organization',
      suspended: false,
    },
  ],
  'organizationRepositories.list': [
    {
      id: 'repo-api',
      installationId: 'inst-acme',
      provider: 'github',
      owner: 'acme',
      name: 'api',
      mode: 'observe',
    },
  ],
};
const ORGANIZATIONS_PROJECT = 'organizations';
/** Members beside the signed-in one, so the Members page shows each role. */
const OTHER_MEMBERS = [
  { id: 'member-mara', role: 'owner', name: 'Mara Okafor', email: 'mara@acme.example' },
  { id: 'member-lin', role: 'member', name: 'Lin Zhang', email: 'lin.zhang@northwind.example' },
  { id: 'member-ivo', role: 'admin', name: 'Ivo Brandt', email: 'ivo@acme.example' },
];
const evidenceDir = process.env.EVIDENCE_DIR;
const routes = (process.env.EVIDENCE_ROUTES ?? '/')
  .split(',')
  .map((route) => route.trim())
  .filter((route) => route.length > 0);
const scenarios: readonly DashboardScenario[] = ['busy', 'empty', 'member', 'new'];
const requestedScenario = process.env.EVIDENCE_SCENARIO ?? 'busy';
const scenario = scenarios.find((candidate) => candidate === requestedScenario);

const settingsScenarios: readonly SettingsScenario[] = ['cloud', 'self-hosted'];
const requestedSettings = process.env.EVIDENCE_SETTINGS ?? 'cloud';
const settings = settingsScenarios.find((candidate) => candidate === requestedSettings);

const scheme = process.env.EVIDENCE_SCHEME === 'dark' ? 'dark' : 'light';
const suffix = scheme === 'dark' ? '-dark' : '';

const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** `/tasks/task-0001?tab=diff` becomes `tasks-task-0001-tab-diff`; `/` becomes `home`. */
function fileStem(route: string): string {
  const stem = route.replaceAll(/[^a-z0-9]+/giu, '-').replaceAll(/^-+|-+$/gu, '');
  return stem === '' ? 'home' : stem;
}

test.describe('Evidence', () => {
  test.skip(evidenceDir === undefined, 'Set EVIDENCE_DIR to capture screenshots');

  for (const route of routes) {
    for (const { width, height } of viewports) {
      test(`captures ${route} at ${width} x ${height}`, async ({ page, goto }, testInfo) => {
        const needsOrganizations =
          ORGANIZATION_ROUTES.has(route) || (onboarding !== undefined && route === '/');
        test.skip(
          needsOrganizations !== (testInfo.project.name === ORGANIZATIONS_PROJECT),
          'Another project captures this route',
        );
        // A typo must fail the run: evidence of the wrong scenario would pass review unnoticed.
        if (scenario === undefined)
          throw new Error(
            `EVIDENCE_SCENARIO must be one of ${scenarios.join(', ')}; got "${requestedScenario}"`,
          );
        if (settings === undefined)
          throw new Error(
            `EVIDENCE_SETTINGS must be one of ${settingsScenarios.join(', ')}; got "${requestedSettings}"`,
          );
        await mockAuthSession(page, !SIGNED_OUT_PATHS.has(route.split('?')[0] ?? route));
        await page.route('**/api/auth/invite/get*', (request) =>
          request.fulfill({ json: INVITATION }),
        );
        await seedDashboard(
          page,
          scenario,
          onboarding === 'chosen' ? CHOSEN_ANSWERS : {},
          OTHER_MEMBERS,
        );
        await seedSettings(page, settings);
        await page.setViewportSize({ width, height });
        // Reduced motion, so a screenshot never catches a menu or a drawer mid fade.
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
        await goto(route, { waitUntil: 'networkidle' });

        const dir = evidenceDir ?? '';
        await mkdir(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, `${fileStem(route)}-${width}${suffix}.png`) });
      });
    }
  }
});
