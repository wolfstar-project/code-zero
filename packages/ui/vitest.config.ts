import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// The app UnoCSS configs import `@code-zero/ui`; point them at the source so their shortcuts are
// tested against the theme in this checkout, not a stale `dist/`. `include` matches the `test`
// script; Knip reads it to find the test files.
export default defineConfig({
  resolve: {
    alias: { '@code-zero/ui': fileURLToPath(new URL('./src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
