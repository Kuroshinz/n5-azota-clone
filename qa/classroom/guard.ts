import { disposableDatabaseUrl } from '../testDbGuard';

/** QA API must never authenticate against or access a non-local database. */
export function classroomQaEnabled(env:Record<string,string|undefined>=process.env): boolean {
  const url=env.ZENOX_CLASSROOM_QA_URL;
  return env.ZENOX_QA_LOCAL_DB==='1'&&env.DATABASE_URL===url&&
    !env.DIRECT_URL&&!env.SHADOW_DATABASE_URL&&disposableDatabaseUrl(url,'zenox_qa_classroom');
}
