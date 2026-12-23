import process from 'node:process';

import type { ConfigOptions } from '@nuxt/test-utils/playwright';
import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:5678';
/** The second preview server: Organizations and the installation service are on. */
const organizationsURL = 'http://localhost:5679';

// Runs `server/auth.config.ts` against an in-memory Better Auth adapter with signup enabled,
// so `test/e2e/test-utils.ts` can sign up and sign in its own throwaway account through the
// real `/api/auth/**` endpoints instead of a live database. `AUTH_DATABASE_URL` still has to
// resolve for `authDatabaseOptionsFromEnvironment` to build, but this placeholder is never
// dialed once the memory adapter overrides `database`.
const serverEnvironment = {
  AUTH_E2E_MEMORY: 'true',
  AUTH_ENABLE_SIGNUP: 'true',
  AUTH_DATABASE_URL: 'postgres://unused:unused@localhost:5432/unused',
  // `nuxt preview` runs the production build, and `@onmax/nuxt-better-auth` only accepts the
  // unprefixed BETTER_AUTH_SECRET fallback in development — production requires this name.
  NUXT_BETTER_AUTH_SECRET: 'playwright-e2e-secret-not-used-in-production',
};

export default defineConfig<ConfigOptions>({
  testDir: './test/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [['html'], ['junit', { outputFile: 'test-report.junit.xml' }]]
    : 'html',
  timeout: 120_000,
  webServer: [
    {
      command: 'aube run start:playwright:webserver',
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: serverEnvironment,
    },
    {
      // `/api/capabilities` is read on the server during SSR, so a browser route mock cannot turn
      // Organizations or the installation service on. This server runs with both on, for the
      // Repositories specs. Every `/rpc/**` call of those specs is mocked, so no value below is
      // ever sent to GitHub or to a database. The first server keeps both off, as a default
      // deployment has them.
      command: 'aube run start:playwright:organizations',
      url: organizationsURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...serverEnvironment,
        AUTH_ENABLE_ORGANIZATIONS: 'true',
        DATABASE_URL: 'postgres://unused:unused@localhost:5432/unused',
        GITHUB_APP_ID: '1',
        GITHUB_APP_PRIVATE_KEY: 'playwright-e2e-key-not-used',
        GITHUB_APP_CLIENT_ID: 'playwright-e2e-client',
        GITHUB_APP_CLIENT_SECRET: 'playwright-e2e-secret-not-used',
        GITHUB_APP_SLUG: 'playwright-e2e',
        ONBOARDING_STATE_SECRET: 'playwright-e2e-state-secret-not-used-in-production',
      },
    },
  ],
  snapshotPathTemplate: '{snapshotDir}/{testFileDir}/{testFileName}-snapshots/{arg}{ext}',
  use: {
    baseURL,
    trace: 'on-first-retry',
    nuxt: {
      rootDir: import.meta.dirname,
      host: baseURL,
    },
  },
  projects: [
    {
      name: 'chromium-headless-shell',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: [
        'repositories.spec.ts',
        'organization.spec.ts',
        'onboarding.spec.ts',
        'marketing-shot.spec.ts',
      ],
    },
    {
      // The specs that need Organizations and the installation service on, and the capture spec,
      // which reaches those pages through `EVIDENCE_ROUTES`.
      name: 'organizations',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: organizationsURL,
        nuxt: { rootDir: import.meta.dirname, host: organizationsURL },
      },
      testMatch: [
        'repositories.spec.ts',
        'organization.spec.ts',
        'onboarding.spec.ts',
        'evidence.spec.ts',
        'marketing-shot.spec.ts',
      ],
    },
  ],
});
