import { defineConfig } from 'vitest/config';

// `include` matches the `test` script; Knip reads it to find the test files.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
