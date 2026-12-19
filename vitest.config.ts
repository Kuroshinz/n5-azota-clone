import { defineConfig } from 'vitest/config';
import path from 'path';
import { assertNoDotenv, assertTestDatabaseEnvironment } from './qa/testDbGuard';

export default defineConfig(({ mode }) => {
  assertNoDotenv(__dirname, mode);
  assertTestDatabaseEnvironment(process.env);
  return {
    root: __dirname,
    test: {
      globals: true,
      environment: 'node',
      fileParallelism: false,
      setupFiles: ['tests/setup-db-guard.ts'],
      // Keep unit workers DB-free even if a generated Prisma client attempts
      // to load dotenv from a shared node_modules location.
      env: { DATABASE_URL: process.env.DATABASE_URL || '' },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  };
});
