import { describe, it, expect } from 'vitest';
import { disposableDatabaseUrl, assertTestDatabaseEnvironment, assertNoDotenv } from '../qa/testDbGuard';
const main='postgresql://fixture@127.0.0.1:55438/zenox_qa_delete';
const classroom='postgresql://fixture:fake@127.0.0.1:55438/zenox_qa_classroom';
describe('fail-closed disposable database preflight',()=>{
 it('accepts only explicit loopback disposable databases and no URL parameters',()=>{
  expect(disposableDatabaseUrl(main,'zenox_qa_delete')).toBe(true);
  expect(disposableDatabaseUrl(classroom,'zenox_qa_classroom')).toBe(true);
  for(const bad of [main+'?schema=public',main+'#fragment',main+'?host=db.invalid',main.replace('127.0.0.1','localhost'),main.replace('127.0.0.1','127.1'),main.replace('127.0.0.1','db.invalid'),main.replace('zenox_qa_delete','zenox'),main.replace(':55438',''),main.replace(':55438',':0'),main.replace('postgresql:','postgres:')])expect(disposableDatabaseUrl(bad)).toBe(false);
 });
 it('refuses unsafe/missing opt-in or alternate DB variables without exposing URL',()=>{
  expect(()=>assertTestDatabaseEnvironment({})).not.toThrow();
  expect(()=>assertTestDatabaseEnvironment({DATABASE_URL:main,ZENOX_QA_LOCAL_DB:'1'})).not.toThrow();
  expect(()=>assertTestDatabaseEnvironment({DATABASE_URL:classroom,ZENOX_QA_LOCAL_DB:'1',ZENOX_CLASSROOM_QA_URL:classroom})).not.toThrow();
  for(const env of [{DATABASE_URL:main},{ZENOX_QA_LOCAL_DB:'1'},{DATABASE_URL:'postgresql://fake-secret@db.invalid:5432/zenox',ZENOX_QA_LOCAL_DB:'1'},{DATABASE_URL:classroom,ZENOX_QA_LOCAL_DB:'1',ZENOX_CLASSROOM_QA_URL:main},{DIRECT_URL:main},{SHADOW_DATABASE_URL:main}]){
   expect(()=>assertTestDatabaseEnvironment(env)).toThrow(/QA database guard/);
   try{assertTestDatabaseEnvironment(env);}catch(e){expect(String(e)).not.toContain('fake-secret');expect(String(e)).not.toContain('postgresql://');}
  }
 });
 it('refuses dotenv files before Prisma or Vite can load them, without reading contents',()=>{
  const root='/fake/repo';
  expect(()=>assertNoDotenv(root,'test',()=>false)).not.toThrow();
  for(const filename of ['.env','.env.local','.env.test','.env.test.local','prisma/.env'])expect(()=>assertNoDotenv(root,'test',path=>path===`${root}/${filename}`)).toThrow(/clean worktree/);
  expect(()=>assertNoDotenv(root,'qa-custom',path=>path===`${root}/.env.qa-custom`)).toThrow(/clean worktree/);
 });
});
