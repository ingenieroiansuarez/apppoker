import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'apps/app/src/**/*.{ts,tsx}'],
      exclude: ['**/*.test.*', '**/index.ts', '**/*.d.ts', '**/testing/**'],
      reporter: ['text-summary', 'lcov'],
      // docs/07, DT-008
      thresholds: {
        'packages/core/src/**': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'packages/application/src/**': { lines: 90, branches: 90, functions: 90, statements: 90 },
        'packages/storage-sqlite/src/**': {
          lines: 90,
          branches: 90,
          functions: 90,
          statements: 90,
        },
      },
    },
  },
});
