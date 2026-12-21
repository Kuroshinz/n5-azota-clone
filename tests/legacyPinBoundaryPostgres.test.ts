import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {prisma} from '@/server/prisma';
import {authService} from '@/server/authService';
import {rowEditRevision} from '@/server/examVersion';
import {GET as detail,PUT as edit,POST as clone} from '@/app/api/exams/[id]/route';
import {GET as admin} from '@/app/api/admin/exams/route';
import {POST as access} from '@/app/api/auth/exam-access/route';
import {issue,admits} from '@/server/examPin';
const enabled=mainPostgresTestEnabled(process.env);
const raw=JSON.stringify({password:'legacy-fake-pin',showResultAfterSubmit:'hidden'}),pin='legacy-fake-pin';
async function fixture(){
 const teacher=await authService.registerSession({fullName:'QA Pin Teacher',phone:'qa-'+crypto.randomUUID(),password:'QaFake-12345'});
 const actor=await prisma.user.update({where:{id:teacher.user.id},data:{role:'ADMIN'}});
 const exam=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'QA Legacy Paper',authorId:actor.id,isPublic:true,settingsJson:raw,questionsJson:JSON.stringify([{id:1,type:'multiple_choice',score:1,rawText:'QA',content:'QA',options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]),durationMinutes:20,totalQuestions:1}});
 const req=(path:string,method='GET',body?:object,token:string|null=teacher.token)=>new NextRequest('http://localhost'+path,{method,headers:token?{authorization:'Bearer '+token}:{},...(body?{body:JSON.stringify(body)}:{})});
 return {teacher,actor,exam,req,params:{params:{id:exam.id}},read:()=>prisma.exam.findUniqueOrThrow({where:{id:exam.id}})};
}
describe.skipIf(!enabled)('legacy PIN writes only after authorization in disposable PostgreSQL',()=>{
 it('public/admin reads, failed PIN, and stale mutation leave legacy row untouched; current metadata save seals PIN',async()=>{
  const f=await fixture(),path='/api/exams/'+f.exam.id,rev=rowEditRevision(f.exam);
  const guest=await detail(f.req(path,'GET',undefined,null),f.params);expect(guest.status).toBe(200);expect((await guest.json()).locked).toBe(true);
  const adminList=await admin(f.req('/api/admin/exams'));expect(adminList.status).toBe(200);
  const selected=(await adminList.json()).exams.find((r:{id:string})=>r.id===f.exam.id);expect(selected.editRevision).toBe(rev);expect(selected.settingsJson).not.toContain(pin);
  const adminDetail=await admin(f.req('/api/admin/exams?id='+f.exam.id));expect(adminDetail.status).toBe(200);expect((await adminDetail.json()).exam.editRevision).toBe(rev);
  expect((await access(f.req('/api/auth/exam-access','POST',{id:f.exam.id,pin:'wrong'},null))).status).toBe(403);
  expect((await edit(f.req(path,'PUT',{title:'stale forbidden',editRevision:'a'.repeat(64)}),f.params)).status).toBe(409);
  expect((await f.read()).settingsJson).toBe(raw);
  const saved=await edit(f.req(path,'PUT',{title:'QA Edited',editRevision:rev}),f.params);expect(saved.status).toBe(200);
  const after=await f.read(),settings=JSON.parse(after.settingsJson);expect(after.title).toBe('QA Edited');expect(settings.password).toBeUndefined();expect(settings.pinDigest).toBeTruthy();expect(settings.showResultAfterSubmit).toBe('hidden');
  expect((await saved.json()).exam.editRevision).toBe(rowEditRevision(after));expect(await issue(f.exam.id,pin)).toBeTruthy();
 });
 it('clones a legacy PIN without rewriting the original; its ticket is distinct',async()=>{
  const f=await fixture(),path='/api/exams/'+f.exam.id;
  const result=await clone(f.req(path,'POST',{action:'clone',sourceRevision:rowEditRevision(f.exam)}),f.params);
  expect(result.status).toBe(200);
  const body=await result.json(),id=body.exam?.id||body.examId||body.id;expect(id).toBeTruthy();
  expect((await f.read()).settingsJson).toBe(raw);
  const copied=await prisma.exam.findUniqueOrThrow({where:{id}});expect(JSON.parse(copied.settingsJson).pinDigest).toBeTruthy();expect(copied.isPublic).toBe(false);
  const ticket=await issue(id,pin);expect(ticket).toBeTruthy();expect(await admits(f.exam.id,ticket)).toBe(false);expect((await f.read()).settingsJson).toBe(raw);
 });
 it('does not migrate the PIN when a concurrent credential reset rejects exam save',async()=>{
  const f=await fixture(),path='/api/exams/'+f.exam.id;
  let ready!:()=>void,release!:()=>void;
  const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
  const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:f.actor.id},data:{passwordHash:'new-fake-hash'}});ready();await hold;},{timeout:15000});
  await locked;const pending=edit(f.req(path,'PUT',{title:'stale forbidden',editRevision:rowEditRevision(f.exam)}),f.params);
  try{
   let blocked=false;for(let i=0;i<50;i++){const [r]=await prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;if(r.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));}
   expect(blocked).toBe(true);
  }finally{release()}
  await writer;const denied=await pending;expect(denied.status).toBe(401);expect((await f.read()).settingsJson).toBe(raw);expect((await f.read()).title).toBe(f.exam.title);
 });
 it('correct legacy PIN unlocks with compare-and-swap and invalidates old edit revision',async()=>{
  const f=await fixture();const ticket=await issue(f.exam.id,pin);expect(ticket).toBeTruthy();
  const after=await f.read();expect(JSON.parse(after.settingsJson).password).toBeUndefined();expect(rowEditRevision(after)).not.toBe(rowEditRevision(f.exam));
  expect(await admits(f.exam.id,ticket)).toBe(true);expect(await issue(f.exam.id,'wrong')).toBeNull();
 });
});
