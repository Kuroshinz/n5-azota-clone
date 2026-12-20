import { existsSync } from 'node:fs';
import { join } from 'node:path';

type Env = Record<string, string | undefined>;
type QaDatabase = 'zenox_qa_delete' | 'zenox_qa_classroom';

/** Explicit opt-in for disposable local PostgreSQL, no hostname tricks or query overrides. */
export function disposableDatabaseUrl(value: unknown, expected?: QaDatabase): boolean {
  if (typeof value !== 'string' || !/^postgresql:\/\/[^/?#\s]+@127\.0\.0\.1:[0-9]+\/(zenox_qa_delete|zenox_qa_classroom)$/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'postgresql:' && url.hostname === '127.0.0.1' && Boolean(url.username) &&
      Number(url.port) > 0 && !url.search && !url.hash &&
      (expected ? url.pathname === `/${expected}` : ['/zenox_qa_delete','/zenox_qa_classroom'].includes(url.pathname));
  } catch { return false; }
}

export function assertTestDatabaseEnvironment(env: Env) {
  const fail = () => { throw new Error('QA database guard: use a clean worktree with no DB for unit tests, or explicitly opt into a disposable 127.0.0.1 QA database. Alternate DB URLs are forbidden.'); };
  if (env.DIRECT_URL || env.SHADOW_DATABASE_URL) fail();
  if (env.DATABASE_URL) {
    if (env.ZENOX_QA_LOCAL_DB !== '1' || !disposableDatabaseUrl(env.DATABASE_URL)) fail();
  } else if (env.ZENOX_QA_LOCAL_DB === '1') fail();
  if (env.ZENOX_CLASSROOM_QA_URL && (env.ZENOX_QA_LOCAL_DB !== '1' || env.DATABASE_URL !== env.ZENOX_CLASSROOM_QA_URL || !disposableDatabaseUrl(env.ZENOX_CLASSROOM_QA_URL,'zenox_qa_classroom'))) fail();
}

export function mainPostgresTestEnabled(env: Env) {
  return env.ZENOX_QA_LOCAL_DB === '1' && disposableDatabaseUrl(env.DATABASE_URL,'zenox_qa_delete') && !env.DIRECT_URL && !env.SHADOW_DATABASE_URL;
}

/** Refuse environment files before Vite or Prisma can load them. Never read their contents. */
export function assertNoDotenv(root: string, mode: string, fileExists: (path: string) => boolean = existsSync) {
  const candidates = ['.env','.env.local',`.env.${mode}`,`.env.${mode}.local`,'.env.production','.env.production.local','prisma/.env'];
  if (candidates.some(file => fileExists(join(root, file)))) {
    throw new Error('QA database guard: environment file detected; use a clean worktree without dotenv files, passing only disposable QA environment variables explicitly.');
  }
}
