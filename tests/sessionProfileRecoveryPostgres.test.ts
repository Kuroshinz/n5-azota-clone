import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {getRecoveryStatus} from '@/server/recoveryCodes';
import {GET as readProfile,PUT as profile} from '@/app/api/auth/me/route';
import {POST as personalCode} from '@/app/api/auth/recovery-code/route';
import {POST as ownerCode} from '@/app/api/admin/recovery-code/route';
import {POST as exportData} from '@/app/api/admin/system/route';
const enabled=mainPostgresTestEnabled(process.env);
const oldPassword='LocalFixture-12345',newPassword='LocalFixture-67890';
async function fixture(){
 const account=await authService.registerSession({fullName:'QA Profile Owner',phone:'qa-'+crypto.randomUUID(),password:oldPassword});
 const owner=await prisma.user.update({where:{id:account.user.id},data:{role:'OWNER'}});
 const target=await prisma.user.create({data:{fullName:'QA Target',phone:'qa-'+crypto.randomUUID(),role:'USER',passwordHash:'fake'}});
 const req=(url:string,method:string,body:object,token=account.token)=>new NextRequest('http://localhost'+url,{method,headers:{authorization:'Bearer '+token},body:JSON.stringify(body)});
 return {account,owner,target,req};
}
async function concurrentChange<T>(actorId:string,action:()=>Promise<T>,data:{passwordHash?:string;role?:string}){
 let ready!:()=>void,release!:()=>void;
 const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
 const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data});ready();await hold;},{timeout:15000});
 await locked;const pending=action();
 try{
  let blocked=false;
  for(let i=0;i<50;i++){
   const [row]=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
   if(row.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
  }
  expect(blocked).toBe(true);
 }finally{release()}
 await writer;return pending;
}
describe.skipIf(!enabled)('current profile, recovery and export identity in disposable PostgreSQL',()=>{
 for(const action of ['profile','personal recovery','owner recovery','owner export'] as const){
  it('refuses '+action+' during a concurrent credential reset',async()=>{
   const f=await fixture(),hash=await authService.hashPassword(newPassword);
   const run=():Promise<Response>=>action==='profile'?profile(f.req('/api/auth/me','PUT',{fullName:'Changed Profile'})):
    action==='personal recovery'?personalCode(f.req('/api/auth/recovery-code','POST',{currentPassword:oldPassword})):
    action==='owner recovery'?ownerCode(f.req('/api/admin/recovery-code','POST',{currentPassword:oldPassword,targetId:f.target.id})):
    exportData(f.req('/api/admin/system','POST',{action:'export'}));
   const r=await concurrentChange(f.owner.id,run,{passwordHash:hash});
   // Repeatable-read export may reject a concurrent modification as a
   // serialization failure instead of a credential failure; both fail closed.
   expect(action==='owner export'?[401,503]:[401]).toContain(r.status);
   const body=await r.json();expect(body.backup).toBeUndefined();expect(body.code==='AUTH_SESSION_INVALID'||action==='owner export').toBe(true);
   expect((await prisma.user.findUniqueOrThrow({where:{id:f.owner.id}})).fullName).toBe(f.owner.fullName);
   expect(await getRecoveryStatus(f.owner.id)).toBeNull();expect(await getRecoveryStatus(f.target.id)).toBeNull();
  });
 }
 it('refuses a stale profile read after reset, fresh session can recover profile',async()=>{
  const f=await fixture();const request=(token:string)=>new NextRequest('http://localhost/api/auth/me',{headers:{authorization:'Bearer '+token}});
  const r=await concurrentChange(f.owner.id,()=>readProfile(request(f.account.token)),{passwordHash:await authService.hashPassword(newPassword)});
  expect([401,503]).toContain(r.status);expect((await r.json()).user).toBeUndefined();
  const login=await authService.loginUser(f.owner.phone,newPassword);
  const fresh=await readProfile(request(login.token));expect(fresh.status).toBe(200);expect(fresh.headers.get('cache-control')).toContain('no-store');
  const body=await fresh.json();expect(body.user.id).toBe(f.owner.id);expect(body.user).not.toHaveProperty('passwordHash');
 });
 it('fails closed if Owner is demoted while the export snapshot starts',async()=>{
  const f=await fixture();const r=await concurrentChange(f.owner.id,()=>exportData(f.req('/api/admin/system','POST',{action:'export'})),{role:'ADMIN'});
  expect([403,503]).toContain(r.status);expect((await r.json()).backup).toBeUndefined();
 });
 it('saves normalized email under a fresh identity and allows email login',async()=>{
  const f=await fixture(),email='qa-'+crypto.randomUUID()+'@example.test';
  const r=await profile(f.req('/api/auth/me','PUT',{fullName:'QA Edited',email:email.toUpperCase()}));
  expect(r.status).toBe(200);expect((await r.json()).user.email).toBe(email);
  expect((await authService.loginUser(email,oldPassword)).user.id).toBe(f.owner.id);
 });
});
