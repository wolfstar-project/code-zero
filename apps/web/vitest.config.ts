import { fileURLToPath } from 'node:url';

import { defineVitestProject } from '@nuxt/test-utils/config';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

/**
 * Two Vitest projects, mirroring the split wolfstar.rocks and npmx.dev use:
 *
 * - `unit` runs pure logic in a plain Node environment with the Nuxt path aliases mapped
 *   manually, so no app build is needed.
 * - `nuxt` boots the real app runtime through `@nuxt/test-utils`, so component and composable
 *   specs exercise the same i18n, auth, and auto-import wiring the dashboard ships with. The DOM
 *   comes from happy-dom rather than a real browser: CI installs no browser binaries for the
 *   unit-test job, and the flows under test have no need for one.
 */
export default defineConfig({
  test: {
    // Logs from tests that pass are expected noise; a failing test still prints its own.
    silent: 'passed-only',
    projects: [
      {
        resolve: {
          alias: {
            '~': fileURLToPath(new URL('./app', import.meta.url)),
            '~~': rootDir,
          },
        },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['test/unit/**/*.{test,spec}.ts', '{app,config,modules}/**/*.{test,spec}.ts'],
        },
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          environment: 'nuxt',
          // `@nuxt/test-utils` boots the whole app in a `beforeAll` hook before the first spec in
          // each worker. On a cold cache or a loaded machine that boot alone outlasts Vitest's
          // default 10 s hook timeout, which fails the file before any assertion runs.
          hookTimeout: 60_000,
          include: ['test/nuxt/**/*.{test,spec}.ts'],
          setupFiles: ['./test/nuxt/setup.ts'],
          environmentOptions: {
            nuxt: {
              rootDir,
              domEnvironment: 'happy-dom',
              overrides: {
                runtimeConfig: {
                  public: {
                    // Leave unset so the Better Auth client falls through to same-origin
                    // resolution; the fetch stub in test/nuxt/setup.ts keeps `/api/auth/**`
                    // requests off the network regardless of what that origin resolves to.
                    siteUrl: '',
                  },
                },
              },
            },
          },
        },
      }),
    ],
  },
});
