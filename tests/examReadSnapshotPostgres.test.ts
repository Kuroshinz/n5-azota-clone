import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {GET as list} from '@/app/api/exams/route';
import {GET as detail} from '@/app/api/exams/[id]/route';
const enabled=mainPostgresTestEnabled(process.env);
const password='QaPaperRead-Fake-12345';
async function fixture(admin=false){
 const account=await authService.registerSession({fullName:'QA Paper Reader',phone:'qa-'+crypto.randomUUID(),password});
 const actor=await prisma.user.update({where:{id:account.user.id},data:{role:admin?'ADMIN':'USER'}});
 const owner=admin?await authService.registerSession({fullName:'QA Paper Owner',phone:'qa-'+crypto.randomUUID(),password}):account;
 const exam=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'QA private paper',authorId:owner.user.id,isPublic:false,questionsJson:JSON.stringify([{id:1,type:'multiple_choice',score:1,rawText:'QA',content:'QA',options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]),totalQuestions:1,durationMinutes:20,settingsJson:'{}'}});
 const req=(path:string,token=account.token)=>new NextRequest('http://localhost'+path,{headers:{authorization:'Bearer '+token}});
 return {actor,exam,req};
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
describe.skipIf(!enabled)('private paper read snapshot in disposable PostgreSQL',()=>{
 for(const kind of ['list','detail'] as const){
  for(const change of ['reset','demote'] as const){
   it('does not disclose private '+kind+' during '+change,async()=>{
    const f=await fixture(change==='demote'),path=kind==='list'?'/api/exams?all=true':'/api/exams/'+f.exam.id;
    const run=(token?:string)=>kind==='list'?list(f.req(path,token)):detail(f.req(path,token),{params:{id:f.exam.id}});
    const result=await race(f.actor.id,()=>run(),change==='reset'?{passwordHash:await authService.hashPassword(password+'new')}:{role:'USER'});
    expect([401,503]).toContain(result.status);const body=await result.json();
    expect(body.success).toBe(false);expect(body).not.toHaveProperty('exam');expect(body).not.toHaveProperty('exams');
    if(change==='demote')await prisma.user.update({where:{id:f.actor.id},data:{role:'ADMIN'}});
    const login=await authService.loginUser(f.actor.phone,change==='reset'?password+'new':password);
    const current=await run(login.token);expect(current.status).toBe(200);
    const payload=await current.json();expect(kind==='list'?payload.exams.some((e:any)=>e.id===f.exam.id):payload.exam.questions[0].correctAnswer==='A').toBe(true);
   },15000);
  }
 }
});
