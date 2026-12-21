import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {authService,SUPER_ADMIN_CONFIG} from '@/server/authService';
import {GET as readProfile,PUT as profile} from '@/app/api/auth/me/route';
import {POST as change} from '@/app/api/auth/change-password/route';
import {POST as personalCode} from '@/app/api/auth/recovery-code/route';
import {POST as ownerCode} from '@/app/api/admin/recovery-code/route';
import {POST as exportData} from '@/app/api/admin/system/route';
const db=vi.hoisted(()=>({$transaction:vi.fn(),$queryRaw:vi.fn(),$executeRaw:vi.fn(),user:{findUnique:vi.fn(),update:vi.fn(),updateMany:vi.fn(),findMany:vi.fn()},exam:{findMany:vi.fn()},submission:{findMany:vi.fn()}}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
const owner={id:'owner',role:'OWNER',phone:'0969001000',fullName:'QA Owner',passwordHash:'fake-before',email:null,createdAt:new Date('2026-12-20')};
const target={...owner,id:'target',role:'USER',phone:'0969001001'};
const changed={...owner,passwordHash:'fake-after'};
const token=authService.createToken({userId:owner.id,role:owner.role,fullName:owner.fullName},owner.passwordHash);
const req=(url:string,method:string,body:object)=>new NextRequest('http://localhost'+url,{method,headers:{authorization:'Bearer '+token},body:JSON.stringify(body)});
beforeEach(()=>{
 vi.restoreAllMocks();vi.resetAllMocks();
 db.user.findUnique.mockResolvedValueOnce(owner).mockResolvedValue(changed);
 db.$transaction.mockImplementation(async fn=>fn(db));
 db.$queryRaw.mockResolvedValue([changed,target]);db.$executeRaw.mockResolvedValue(1);
 db.user.update.mockResolvedValue({...owner,fullName:'QA Changed'});
 db.user.updateMany.mockResolvedValue({count:1});db.user.findMany.mockResolvedValue([target]);db.exam.findMany.mockResolvedValue([]);db.submission.findMany.mockResolvedValue([]);
 vi.spyOn(authService,'comparePassword').mockResolvedValue(true);
 vi.spyOn(authService,'hashPassword').mockResolvedValue('fake-new');
});
describe('current credential in profile, recovery and export',()=>{
 it('refuses stale private profile reads and does not expose credentials or driver failures',async()=>{
  const request=new NextRequest('http://localhost/api/auth/me',{headers:{authorization:'Bearer '+token}});
  let r=await readProfile(request);expect(r.status).toBe(401);expect((await r.json()).user).toBeUndefined();
  db.user.findUnique.mockReset();db.user.findUnique.mockResolvedValue(owner);db.$queryRaw.mockResolvedValue([owner]);
  r=await readProfile(request);expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');
  expect((await r.json()).user).not.toHaveProperty('passwordHash');
  db.$transaction.mockRejectedValue(new Error('private-driver-detail'));
  r=await readProfile(request);expect(r.status).toBe(503);expect(await r.text()).not.toContain('private-driver-detail');
 });

 it.each([
  ['profile edit',()=>profile(req('/api/auth/me','PUT',{fullName:'QA Changed'}))],
  ['password change',()=>change(req('/api/auth/change-password','POST',{oldPassword:'FakeLocal-12345',newPassword:'NewFakeLocal-67890'}))],
  ['personal recovery issue',()=>personalCode(req('/api/auth/recovery-code','POST',{currentPassword:'NewFakeLocal-67890'}))],
  ['owner recovery issue',()=>ownerCode(req('/api/admin/recovery-code','POST',{targetId:target.id,currentPassword:'NewFakeLocal-67890'}))],
  ['owner export',()=>exportData(req('/api/admin/system','POST',{action:'export'}))],
 ] as const)('rejects %s after credential changes',async(_name,run)=>{
  const r=await run();expect(r.status).toBe(401);expect((await r.json()).code).toBe('AUTH_SESSION_INVALID');
  for(const op of [db.user.update,db.user.updateMany,db.$executeRaw,db.user.findMany,db.exam.findMany,db.submission.findMany])expect(op).not.toHaveBeenCalled();
 });
 it('does not export data after an initially authorized owner is demoted',async()=>{
  db.$queryRaw.mockResolvedValue([{...owner,role:'ADMIN'}]);
  const r=await exportData(req('/api/admin/system','POST',{action:'export'}));expect(r.status).toBe(403);expect(db.user.findMany).not.toHaveBeenCalled();expect(db.submission.findMany).not.toHaveBeenCalled();
 });
 it('refuses a reserved email for an unrelated identity under the current lock',async()=>{
  db.$queryRaw.mockResolvedValue([owner]);
  const r=await profile(req('/api/auth/me','PUT',{email:SUPER_ADMIN_CONFIG.email}));expect(r.status).toBe(400);expect(db.user.update).not.toHaveBeenCalled();
 });
 it('normalizes email for login consistency and returns safe metadata to the current session',async()=>{
  db.$queryRaw.mockResolvedValue([owner]);db.user.update.mockImplementation(async({data})=>({...owner,...data}));
  const r=await profile(req('/api/auth/me','PUT',{fullName:'QA Changed',email:' QA@Example.TEST '}));expect(r.status).toBe(200);
  const data=await r.json();expect(data.user.email).toBe('qa@example.test');expect(data.user).not.toHaveProperty('passwordHash');expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({data:{fullName:'QA Changed',email:'qa@example.test'}}));
 });
});
