import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {GET as users} from '@/app/api/admin/users/route';
import {GET as grades} from '@/app/api/admin/submissions/route';
import {GET as stats} from '@/app/api/admin/stats/route';
import {GET as system} from '@/app/api/admin/system/route';
import {GET as analytics} from '@/app/api/admin/exams/route';
const enabled=mainPostgresTestEnabled(process.env);
const oldPassword='QaRead-Fake-12345',newPassword='QaRead-Fake-67890';
const routes=[
 ['users',users,'/api/admin/users'],['grades',grades,'/api/admin/submissions'],['grade detail',grades,'/api/admin/submissions?id='],
 ['stats',stats,'/api/admin/stats'],['system',system,'/api/admin/system'],['analytics',analytics,'/api/admin/exams?analytics=true&id='],
 ['exam list',analytics,'/api/admin/exams'],['exam detail',analytics,'/api/admin/exams?id='],
] as const;
async function fixture(){
 const account=await authService.registerSession({fullName:'QA Read Admin',phone:'qa-'+crypto.randomUUID(),password:oldPassword});
 const actor=await prisma.user.update({where:{id:account.user.id},data:{role:'ADMIN'}});
 const exam=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'QA Read Paper',authorId:actor.id,questionsJson:JSON.stringify([{id:1,type:'multiple_choice',score:1,rawText:'QA',content:'QA',options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]),totalQuestions:1,durationMinutes:20,settingsJson:'{}'}});
 const grade=await prisma.submission.create({data:{id:crypto.randomUUID(),examId:exam.id,userId:actor.id,studentName:'QA read marker',answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:1,totalScore:1}});
 return {actor,exam,grade,req:(path:string,token=account.token)=>new NextRequest('http://localhost'+path,{headers:{authorization:'Bearer '+token}})};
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
describe.skipIf(!enabled)('admin reads race current authority in disposable PostgreSQL',()=>{
 for(const [name,handler,path] of routes){
  for(const change of ['reset','demote'] as const){
   it('refuses '+name+' after concurrent '+change,async()=>{
    const f=await fixture(),url=path.endsWith('id=')?path+(name==='analytics'||name==='exam detail'?f.exam.id:f.grade.id):path;
    const mutation=change==='reset'?{passwordHash:await authService.hashPassword(newPassword)}:{role:'USER'};
    const response=await concurrentChange<Response>(f.actor.id,()=>handler(f.req(url)),mutation);
    expect(change==='reset'?[401,503]:[403,503]).toContain(response.status);
    const body=await response.json();expect(body.success).toBe(false);
    for(const key of ['users','submissions','submission','exam','analytics','stats','recent','counts','activityLogs'])expect(body).not.toHaveProperty(key);
    expect(JSON.stringify(body)).not.toContain('QA read marker');
    if(change==='demote')await prisma.user.update({where:{id:f.actor.id},data:{role:'ADMIN'}});
    const login=await authService.loginUser(f.actor.phone,change==='reset'?newPassword:oldPassword);
    const current=await handler(f.req(url,login.token));expect(current.status).toBe(200);expect(current.headers.get('cache-control')).toContain('no-store');
    expect((await current.json()).success).toBe(true);
   },15000);
  }
 }
});
