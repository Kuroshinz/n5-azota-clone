import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {PATCH as publish} from '@/app/api/admin/exams/route';
import {POST as createUser,PUT as editUser,DELETE as removeUser} from '@/app/api/admin/users/route';
import {DELETE as removeGrade} from '@/app/api/admin/submissions/route';
import {POST as submit} from '@/app/api/submissions/route';
import {POST as start} from '@/app/api/exams/[id]/attempt/route';
import {examService} from '@/server/examService';
import {examVersion} from '@/server/examVersion';
import {submissionEditRevision} from '@/server/submissionDeletion';
import {rowEditRevision} from '@/server/examVersion';
const enabled=mainPostgresTestEnabled(process.env);
const user=(role='USER')=>prisma.user.create({data:{phone:'qa-'+crypto.randomUUID(),fullName:'QA credential actor',role,passwordHash:'fake-before'}});
async function fixture(){
 const [actor,teacher,target]=await Promise.all([user('ADMIN'),user(),user()]);
 const paper=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'QA credential paper',authorId:teacher.id,totalQuestions:1,durationMinutes:20,isPublic:true,settingsJson:'{"showResultAfterSubmit":"hidden"}',questionsJson:JSON.stringify([{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}])}});
 const grade=await prisma.submission.create({data:{id:crypto.randomUUID(),examId:paper.id,userId:teacher.id,score:10,totalScore:10,answersJson:'{"1":"A"}',proctoringReportJson:'{}'}});
 const token=authService.createToken({userId:actor.id,role:actor.role,fullName:actor.fullName},actor.passwordHash);
 const req=(url:string,method:string,body?:object,headers?:Record<string,string>)=>new NextRequest('http://localhost'+url,{method,headers:{authorization:'Bearer '+token,...headers},...(body?{body:JSON.stringify(body)}:{})});
 const attemptId=crypto.randomUUID();
 const attempt=()=>submit(req('/api/submissions','POST',{examId:paper.id,attemptId,expectedUserId:actor.id,answers:{1:'A'}}));
 return {actor,target,paper,grade,attempt,req};
}
async function whileReset<T>(actorId:string,run:()=>Promise<T>,data:{passwordHash?:string;role?:string}={passwordHash:'fake-after'}){
 let ready!:()=>void,release!:()=>void;
 const started=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
 const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data});ready();await hold;},{timeout:10000});
 await started;const pending=run();
 try{
  let blocked=false;
  for(let i=0;i<50;i++){
   const [row]=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM users%FOR %'`;
   if(row.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
  }
  expect(blocked).toBe(true);
 }finally{release();}
 await writer;return pending;
}
describe.skipIf(!enabled)('current credential under transaction lock (disposable PostgreSQL)',()=>{
 for(const action of ['publish','create','edit','delete account','delete grade','submit'] as const){
  it('refuses '+action+' after credential reset with no partial write',async()=>{
   const f=await fixture(),phone='qa-'+crypto.randomUUID().slice(0,16);
   const run=()=>action==='publish'?publish(f.req('/api/admin/exams','PATCH',{examId:f.paper.id,isPublic:false,editRevision:rowEditRevision(f.paper)})):
     action==='create'?createUser(f.req('/api/admin/users','POST',{phone,fullName:'QA New Account',password:'FakeLocal-12345'})):
     action==='edit'?editUser(f.req('/api/admin/users','PUT',{userId:f.target.id,fullName:'Changed QA'})):
     action==='delete account'?removeUser(f.req('/api/admin/users?userId='+f.target.id,'DELETE')):
     action==='delete grade'?removeGrade(f.req('/api/admin/submissions?id='+f.grade.id,'DELETE',undefined,{'x-submission-edit-revision':submissionEditRevision(f.grade)})):f.attempt();
   const response=await whileReset(f.actor.id,run);
   expect(response.status).toBe(401);expect((await response.json()).code).toBe('AUTH_SESSION_INVALID');
   expect(await prisma.exam.findUnique({where:{id:f.paper.id}})).toEqual(f.paper);
   expect(await prisma.user.findUnique({where:{id:f.target.id}})).toEqual(f.target);
   expect(await prisma.user.findUnique({where:{phone}})).toBeNull();
   expect(await prisma.submission.findMany({where:{examId:f.paper.id}})).toEqual([f.grade]);
  });
 }
 for(const change of ['reset','demote'] as const){
  it('refuses signed attempt lease during '+change,async()=>{
   const f=await fixture();await prisma.exam.update({where:{id:f.paper.id},data:{isPublic:false}});
   const version=examVersion((await examService.getExam(f.paper.id))!);
   const run=()=>start(f.req('/api/exams/'+f.paper.id+'/attempt','POST',{attemptId:crypto.randomUUID(),examVersion:version,expectedUserId:f.actor.id}),{params:{id:f.paper.id}});
   const r=await whileReset(f.actor.id,run,change==='reset'?{passwordHash:'fake-after'}:{role:'USER'});
   expect([401,503]).toContain(r.status);expect((await r.json()).attemptToken).toBeUndefined();
   expect(await prisma.submission.count({where:{examId:f.paper.id}})).toBe(1);
  });
 }
 for(const change of ['reset','demote'] as const){
  it('rejects preview grading during '+change+' without creating a submission',async()=>{
   const f=await fixture();
   const run=()=>submit(f.req('/api/submissions','POST',{examId:f.paper.id,isPreview:true,answers:{1:'A'}}));
   const response=await whileReset(f.actor.id,run,change==='reset'?{passwordHash:'fake-after'}:{role:'USER'});
   expect([401,503]).toContain(response.status);
   const out=await response.json();expect(out.success).toBe(false);expect(out).not.toHaveProperty('submission');
   expect(await prisma.submission.count({where:{examId:f.paper.id}})).toBe(1);
  });
 }
 it('does not allow a demoted administrator to submit a private paper',async()=>{
  const f=await fixture();await prisma.exam.update({where:{id:f.paper.id},data:{isPublic:false}});
  const response=await whileReset(f.actor.id,f.attempt,{role:'USER'});
  expect(response.status).toBe(403);expect((await response.json()).code).toBe('EXAM_ACCESS_CHANGED');
  expect(await prisma.submission.count({where:{examId:f.paper.id}})).toBe(1);
 });
 it('allows a now ordinary student to submit a public paper without revealing hidden score',async()=>{
  const f=await fixture();const response=await whileReset(f.actor.id,f.attempt,{role:'USER'});
  expect(response.status).toBe(200);expect((await response.json()).submission.score).toBeNull();
  const grade=await prisma.submission.findFirstOrThrow({where:{examId:f.paper.id,userId:f.actor.id}});
  expect(grade.score).toBe(10);expect(await prisma.submission.count({where:{examId:f.paper.id}})).toBe(2);
 });
});
