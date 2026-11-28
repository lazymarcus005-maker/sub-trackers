import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'domain',
          include: ['packages/domain/src/__tests__/**/*.test.ts'],
          coverage: {
            provider: 'v8',
            include: ['packages/domain/src/**/*.ts'],
            exclude: [
              'packages/domain/src/__tests__/**',
              'packages/domain/src/index.ts',
              'packages/domain/src/schemas/**',
            ],
            thresholds: { lines: 90 },
            reporter: ['text', 'text-summary'],
          },
        },
      },
      {
        test: {
          name: 'api',
          include: ['apps/api/src/__tests__/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
