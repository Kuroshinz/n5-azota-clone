import {rememberCredential} from '@/server/sessionAuthority';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '../src/app/api/admin/system/route';
const db = vi.hoisted(()=>({
  enabled:true, role:'OWNER', transaction:vi.fn(),$queryRaw:vi.fn(),
  user:{findMany:vi.fn(),count:vi.fn()}, exam:{findMany:vi.fn(),count:vi.fn()}, submission:{findMany:vi.fn(),count:vi.fn()},
}));
vi.mock('@/server/prisma',()=>({get isDatabaseConfigured(){return db.enabled;},prisma:{$transaction:db.transaction,user:db.user,exam:db.exam,submission:db.submission}}));
vi.mock('@/server/authService',()=>({
  getAuthUser:()=>rememberCredential({userId:'owner',role:db.role},'fake'),isAdminOrOwner:(u:{role:string})=>['ADMIN','OWNER'].includes(u.role),
  isOwner:(u:{role:string})=>u.role==='OWNER',getLocalUsers:()=>[{id:'demo'}],
}));
const req=(body:unknown)=>new NextRequest('http://localhost/api/admin/system',{method:'POST',body:JSON.stringify(body)});
beforeEach(()=>{
  db.enabled=true;db.role='OWNER';vi.resetAllMocks();
  db.user.findMany.mockResolvedValue([{id:'real-user'}]);
  db.exam.findMany.mockResolvedValue([{id:'real-exam',settingsJson:'{"password":"qa-pin","pinDigest":"qa-secret"}'}]);
  db.submission.findMany.mockResolvedValue([{id:'real-submission',score:0}]);
  db.user.count.mockResolvedValue(1);db.exam.count.mockResolvedValue(2);db.submission.count.mockResolvedValue(3);
  db.transaction.mockImplementation((fn)=>fn(db));
  db.$queryRaw.mockImplementation(async()=>[{id:'owner',role:db.role,passwordHash:'fake'}]);
});
afterEach(()=>vi.unstubAllEnvs());
it('rejects old restore requests rather than reporting partially restored submissions',async()=>{
  const result=await POST(req({action:'restore',backup:{exams:[],users:[],submissions:[{id:'qa-sub',examId:'qa-exam',studentName:'QA'}]}}));
  expect(result.status).toBe(409);
  expect(await result.json()).toMatchObject({success:false});
});
it('returns unavailable rather than a successful demo export on PostgreSQL failure',async()=>{
  db.user.findMany.mockRejectedValue(new Error('private-db-error'));
  const result=await POST(req({action:'export'}));
  expect(result.status).toBe(503);
  const raw=await result.text();
  expect(raw).not.toContain('private-db-error');
  expect(raw).not.toContain('demo');
});
it('returns a consistent data export with explicit non-restorable label and no PIN digest',async()=>{
  const res=await POST(req({action:'export'}));
  expect(res.status).toBe(200);
  const data=await res.json();
  expect(data).toMatchObject({success:true,source:'postgresql',restorable:false,backup:{users:[{id:'real-user'}],submissions:[{id:'real-submission',score:0}]}});
  expect(data.backup.exams[0].settingsJson).not.toContain('qa-pin');
  expect(data.backup.exams[0].settingsJson).not.toContain('qa-secret');
});
it('never exports local demo rows as production data',async()=>{
  db.enabled=false;vi.stubEnv('NODE_ENV','production');
  expect((await POST(req({action:'export'}))).status).toBe(503);
});
it('still denies an ordinary admin from exporting all user data',async()=>{
  db.role='ADMIN';
  expect((await POST(req({action:'export'}))).status).toBe(403);
});

const healthReq=()=>new NextRequest('http://localhost/api/admin/system');
it('does not label demo activity as healthy PostgreSQL when a query fails',async()=>{
  db.user.count.mockRejectedValue(new Error('private-db-error'));
  const result=await GET(healthReq());
  expect(result.status).toBe(503);
  const data=await result.json();
  expect(data).toMatchObject({success:false,system:{databaseStatus:'unavailable'}});
  expect(data.counts).toBeUndefined();
  expect(JSON.stringify(data)).not.toContain('private-db-error');
});
it('labels confirmed and demo data distinctly; production without DB is unavailable',async()=>{
  let response=await GET(healthReq());
  expect(await response.json()).toMatchObject({success:true,system:{databaseStatus:'confirmed'},counts:{users:1,exams:2,submissions:3}});
  db.enabled=false;
  response=await GET(healthReq());
  expect(await response.json()).toMatchObject({success:true,system:{databaseStatus:'local-demo'}});
  vi.stubEnv('NODE_ENV','production');
  response=await GET(healthReq());expect(response.status).toBe(503);
});
it('does not pretend to clear cache for legacy clients',async()=>{
  const response=await POST(req({action:'clear_cache'}));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({success:false});
});
