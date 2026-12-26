import {beforeEach,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
const state=vi.hoisted(()=>({actor:{userId:'B',phone:'0990000000',role:'OWNER',fullName:'QA B'}}));
vi.mock('@/server/authService',async importOriginal=>({...await importOriginal<typeof import('@/server/authService')>(),getAuthUser:async()=>state.actor}));
import * as users from '@/app/api/admin/users/route';
import * as exams from '@/app/api/admin/exams/route';
import * as submissions from '@/app/api/admin/submissions/route';
import * as system from '@/app/api/admin/system/route';
import * as stats from '@/app/api/admin/stats/route';
import * as recovery from '@/app/api/admin/recovery-code/route';
beforeEach(()=>{state.actor.role='OWNER';});
it('rejects all administrative reads and mutations for the wrong displayed actor before accessing data',async()=>{
 for(const [path,routes] of Object.entries({users,exams,submissions,system,stats,'recovery-code':recovery})){
  for(const [method,handler] of Object.entries(routes)){
   if(typeof handler!=='function'||!['GET','POST','PUT','PATCH','DELETE'].includes(method))continue;
   for(const expected of ['A','']){
    const response=await handler(new NextRequest('http://localhost/api/admin/'+path,{method,headers:{'x-zenox-expected-user':expected},...(method==='GET'?{}:{body:'invalid JSON deliberate'})}));
    expect(response.status,path+' '+method).toBe(409);
    expect(await response.json()).toMatchObject({code:'ACCOUNT_IDENTITY_CHANGED'});
    expect(response.headers.get('cache-control')).toContain('no-store');
   }
  }
 }
});
it('retains existing permission checks for matching/legacy regular accounts',async()=>{
 state.actor.role='USER';
 for(const expected of ['B',undefined]){
  const r=await stats.GET(new NextRequest('http://localhost/api/admin/stats',{headers:expected?{'x-zenox-expected-user':expected}:{}}));expect(r.status).toBe(403);
 }
});
