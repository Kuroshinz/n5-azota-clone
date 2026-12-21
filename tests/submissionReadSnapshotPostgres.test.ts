import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect,vi} from 'vitest';
import {examService} from '@/server/examService';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {GET as list} from '@/app/api/submissions/route';
import {GET as board} from '@/app/api/exams/[id]/leaderboard/route';
import {GET as detail} from '@/app/api/submissions/[id]/route';
const enabled=mainPostgresTestEnabled(process.env);
const password='QaGradeRead-Fake-12345';
async function fixture(admin=false){
 const account=await authService.registerSession({fullName:'QA Paper Reader',phone:'qa-'+crypto.randomUUID(),password});
 const actor=await prisma.user.update({where:{id:account.user.id},data:{role:admin?'ADMIN':'USER'}});
 const owner=admin?await authService.registerSession({fullName:'QA Paper Owner',phone:'qa-'+crypto.randomUUID(),password}):account;
 const exam=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'QA private paper',authorId:owner.user.id,isPublic:false,questionsJson:JSON.stringify([{id:1,type:'multiple_choice',score:1,rawText:'QA',content:'QA',options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]),totalQuestions:1,durationMinutes:20,settingsJson:'{}'}});
 const req=(path:string,token=account.token)=>new NextRequest('http://localhost'+path,{headers:{authorization:'Bearer '+token}});
 const grade=await prisma.submission.create({data:{id:crypto.randomUUID(),examId:exam.id,userId:owner.user.id,studentName:'QA Grade Read',answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:1,totalScore:1}});
 return {actor,exam,grade,req};
}
async function race(actorId:string,action:()=>Promise<Response>,data:{passwordHash?:string;role?:string}){
 let ready!:()=>void,release!:()=>void;
 const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
 const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data});ready();await hold;},{timeout:15000});
 await locked;const pending=action();
 try{
  let blocked=false;
  for(let i=0;i<50;i++){
   const [r]=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
   if(r.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
  }
  expect(blocked).toBe(true);
 }finally{release()}
 await writer;return pending;
}
describe.skipIf(!enabled)('grade read snapshots in disposable PostgreSQL',()=>{
 for(const kind of ['history','list','detail','board'] as const){
  it('denies '+kind+' after concurrent credential reset',async()=>{
    const f=await fixture(false);
    const run=(token?:string)=>kind==='history'?list(f.req('/api/submissions?myHistory=true',token)):kind==='list'?list(f.req('/api/submissions?examId='+f.exam.id,token)):kind==='detail'?detail(f.req('/api/submissions/'+f.grade.id,token),{params:{id:f.grade.id}}):board(f.req('/api/exams/'+f.exam.id+'/leaderboard',token),{params:{id:f.exam.id}});
    const result=await race(f.actor.id,()=>run(),{passwordHash:await authService.hashPassword(password+'new')});
    expect([401,503]).toContain(result.status);const body=await result.json();
    expect(body.success).toBe(false);for(const key of ['submission','submissions','leaderboard','exam'])expect(body).not.toHaveProperty(key);
    const login=await authService.loginUser(f.actor.phone,password+'new');const current=await run(login.token);
    expect(current.status).toBe(200);expect((await current.json()).success).toBe(true);
  },15000);
 }
 it('returns paper and first grade from the same repeatable read despite concurrent edit',async()=>{
  const f=await fixture(true);
  // Disposable fixture only: remove initial row to simulate an unattempted paper.
  await prisma.submission.delete({where:{id:f.grade.id}});
  let fetched!:()=>void,release!:()=>void;
  const ready=new Promise<void>(r=>{fetched=r}),hold=new Promise<void>(r=>{release=r});
  const get=examService.getExam.bind(examService);
  const spy=vi.spyOn(examService,'getExam').mockImplementationOnce(async(id,tx)=>{
    const result=await get(id,tx);fetched();await hold;return result;
  });
  const path='/api/submissions?examId='+f.exam.id+'&includePaper=true';
  const pending=list(f.req(path));
  try{
    await ready;
    // Different transaction commits the edit and first grade atomically.
    await prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:f.exam.id},data:{title:'QA revised paper',questionsJson:f.exam.questionsJson.replace('"correctAnswer":"A"','"correctAnswer":"B"')}});
      await tx.submission.create({data:{id:f.grade.id,examId:f.exam.id,userId:f.grade.userId,studentName:'QA new version',answersJson:'{"1":"B"}',proctoringReportJson:'{}',score:1,totalScore:1}});
    });
  }finally{release();spy.mockRestore();}
  const original=await pending;expect(original.status).toBe(200);const old=await original.json();
  expect(old.exam.title).toBe(f.exam.title);expect(old.exam.questions[0].correctAnswer).toBe('A');expect(old.submissions).toEqual([]);
  const current=await list(f.req(path));expect(current.status).toBe(200);const data=await current.json();
  expect(data.exam.title).toBe('QA revised paper');expect(data.exam.questions[0].correctAnswer).toBe('B');expect(data.submissions).toHaveLength(1);
  expect(data.examVersion).not.toBe(old.examVersion);
 },15000);
 it('does not give a demoted manager another user private result',async()=>{
  const f=await fixture(true);
  const run=(token?:string)=>detail(f.req('/api/submissions/'+f.grade.id,token),{params:{id:f.grade.id}});
  const old=await race(f.actor.id,()=>run(),{role:'USER'});expect([401,503]).toContain(old.status);
  expect((await old.json()).success).toBe(false);
  const fresh=await authService.loginUser(f.actor.phone,password);
  expect((await run(fresh.token)).status).toBe(403);
 },15000);
});
