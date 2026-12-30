import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
import {rememberCredential} from '@/server/sessionAuthority';
const db=vi.hoisted(()=>({findMany:vi.fn(),findUnique:vi.fn(),updateMany:vi.fn()}));
const transaction=vi.hoisted(()=>({run:vi.fn(),lock:vi.fn(),classroomRole:vi.fn()}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:{exam:db,$transaction:transaction.run,$queryRaw:transaction.lock}}));
let actor:{userId:string;role:string;fullName:string}|null={userId:'teacher',role:'USER',fullName:'QA'};
vi.mock('@/server/authService',()=>({getAuthUser:async()=>actor&&rememberCredential(actor,'old-fake'),isAdminOrOwner:(u:any)=>u?.role==='ADMIN'}));
import {rowEditRevision} from '@/server/examVersion';
import { examService } from '@/server/examService';
import { GET as list } from '@/app/api/exams/route';
import { GET as detail } from '@/app/api/exams/[id]/route';
const req=(suffix:string)=>new NextRequest('http://localhost'+suffix);
const paper={id:'paper',title:'QA',authorId:'teacher',durationMinutes:20,totalQuestions:1,questionsJson:'[]',settingsJson:'{}',isPublic:true,createdAt:new Date(),author:null,_count:{submissions:2}};
beforeEach(()=>{vi.resetAllMocks();actor={userId:'teacher',role:'USER',fullName:'QA'};transaction.classroomRole.mockResolvedValue([{role:'teacher'}]);transaction.run.mockImplementation(fn=>fn({exam:db,$queryRaw:(...args:any[])=>Array.isArray(args[0])&&args[0].join('').includes('zenox_classroom_profiles')?transaction.classroomRole(...args):transaction.lock(...args)}));transaction.lock.mockImplementation(()=>[{id:actor?.userId,role:actor?.role,phone:'QA',passwordHash:'old-fake'}]);db.findMany.mockResolvedValue([paper]);db.findUnique.mockResolvedValue(paper);});
describe('Verified exam reads',()=>{
 it('refuses credential changes before reading a private paper or list',async()=>{
   transaction.lock.mockResolvedValue([{id:'teacher',role:'USER',phone:'QA',passwordHash:'new-fake'}]);
   for(const r of [await list(req('/api/exams')),await detail(req('/api/exams/paper'),{params:{id:'paper'}})]){
    expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toContain('no-store');expect((await r.json()).code).toBe('AUTH_SESSION_INVALID');
   }
   expect(db.findMany).not.toHaveBeenCalled();expect(db.findUnique).not.toHaveBeenCalled();
 });
 it('uses the locked actor role, not the previously authenticated administrator role',async()=>{
   actor={userId:'other',role:'ADMIN',fullName:'QA'};
   transaction.lock.mockResolvedValue([{id:'other',role:'USER',phone:'QA',passwordHash:'old-fake'}]);
   const r=await list(req('/api/exams?all=true'));expect(r.status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({authorId:'other'});
   db.findUnique.mockResolvedValue({...paper,isPublic:false});
   expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(403);
   expect(transaction.run.mock.calls[0][1]).toMatchObject({isolationLevel:'RepeatableRead'});
 });

 it('scopes public catalog at DB and fetches only summary fields while owner gets their own full exams',async()=>{
   let r=await list(req('/api/exams'));expect(r.status).toBe(200);expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({authorId:'teacher'});
   expect(r.headers.get('cache-control')).toContain('no-store');
   actor=null;r=await list(req('/api/exams?public=true'));expect(r.status).toBe(200);
   const query=db.findMany.mock.calls.at(-1)?.[0];
   expect(query.where).toEqual({isPublic:true});expect(query.select.questionsJson).toBeUndefined();expect(query.select.settingsJson).toBeUndefined();
   const publicRows=(await r.json()).exams;expect(publicRows).toEqual([expect.objectContaining({id:'paper',submissionCount:2})]);expect(publicRows[0]).not.toHaveProperty('questionsJson');expect(publicRows[0]).not.toHaveProperty('authorId');
 });
 it('refuses guests and projects only explicit fields for signed-in learners',async()=>{
   const fixture={...paper,author:{id:'teacher',fullName:'QA teacher',phone:'QA_PRIVATE_PHONE'},questionsJson:JSON.stringify([{id:1,content:'QA question',rawText:'QA_PRIVATE_RAW',type:'multiple_choice',score:10,options:[{key:'A',content:'QA A',correctAnswer:true,internal:'QA_PRIVATE_OPTION'}],correctAnswer:'A',explanation:'QA_PRIVATE_KEY',audioUrl:'https://example.invalid/qa.mp3',audioPlayLimit:2}]),settingsJson:JSON.stringify({shuffleQuestions:true,internalMemo:'QA_PRIVATE_SETTING'})};
   db.findUnique.mockResolvedValue(fixture);
  actor=null;
  expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(401);
  {
   actor={userId:'learner',role:'USER',fullName:'QA'};const r=await detail(req('/api/exams/paper'),{params:{id:'paper'}});expect(r.status).toBe(200);
     const out=await r.json();expect(out.isAuthor).toBe(false);expect(out.examVersion).toMatch(/^[a-f0-9]{64}$/);
     expect(out.exam.author).toBeUndefined();expect(out.exam.authorId).toBeUndefined();expect(out.exam.editRevision).toBeUndefined();
     expect(out.exam.questions[0]).toMatchObject({rawText:'QA question',options:[{key:'A',content:'QA A'}],audioPlayLimit:2});
     expect(out.exam.questions[0].options).toEqual([{key:'A',content:'QA A'}]);
     expect(out.exam.settings.shuffleQuestions).toBe(true);expect(JSON.stringify(out)).not.toContain('QA_PRIVATE_');
   }
   actor={userId:'teacher',role:'USER',fullName:'QA'};
   const owned=await (await detail(req('/api/exams/paper'),{params:{id:'paper'}})).json();
   expect(owned.exam.author.phone).toBe('QA_PRIVATE_PHONE');expect(owned.exam.questions[0].correctAnswer).toBe('A');expect(owned.exam.editRevision).toMatch(/^[a-f0-9]{64}$/);
 });
 it('does not expose extra settings in locked or scheduled detail',async()=>{
actor={userId:'learner',role:'USER',fullName:'QA'};
   for(const settings of [{pinDigest:'QA_PRIVATE_DIGEST',internalMemo:'QA_PRIVATE_SETTING'},{startTime:'2099-01-01T09:00:00Z',internalMemo:'QA_PRIVATE_SETTING'}]){
     db.findUnique.mockResolvedValue({...paper,settingsJson:JSON.stringify(settings)});
     const r=await detail(req('/api/exams/paper'),{params:{id:'paper'}});expect(r.status).toBe(200);const out=await r.json();
     expect(out.exam.questions).toEqual([]);expect(JSON.stringify(out)).not.toContain('QA_PRIVATE_');
     if('pinDigest' in settings)expect(out.exam.settings.password).toBeTruthy();
   }
 });
 it('never rewrites a legacy PIN on public, owner or unauthorized private GET',async()=>{
   const raw=JSON.stringify({password:'QA_PRIVATE_PIN'}),legacy={...paper,settingsJson:raw};
   db.findUnique.mockResolvedValue(legacy);db.updateMany.mockResolvedValue({count:1});
  actor={userId:'learner',role:'USER',fullName:'QA'};const guest=await detail(req('/api/exams/paper'),{params:{id:'paper'}});
   expect(guest.status).toBe(200);const body=await guest.json();expect(body.locked).toBe(true);expect(body.exam.questions).toEqual([]);
   expect(JSON.stringify(body)).not.toContain('QA_PRIVATE_PIN');
   actor={userId:'teacher',role:'USER',fullName:'QA'};
   const owner=await detail(req('/api/exams/paper'),{params:{id:'paper'}});expect(owner.status).toBe(200);expect((await owner.json()).exam.editRevision).toBe(rowEditRevision(legacy));
  actor={userId:'learner',role:'USER',fullName:'QA'};db.findUnique.mockResolvedValue({...legacy,isPublic:false});
   expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(403);
   expect(db.updateMany).not.toHaveBeenCalled();
 });
 it('reports database outage as 503 instead of success with memory/empty results',async()=>{
   db.findMany.mockRejectedValue(new Error('QA private DB detail'));db.findUnique.mockRejectedValue(new Error('QA private DB detail'));
   for(const response of [await list(req('/api/exams')),await list(req('/api/exams?public=true')),await detail(req('/api/exams/paper'),{params:{id:'paper'}})]){
     expect(response.status).toBe(503);expect(response.headers.get('cache-control')).toContain('no-store');
     expect(JSON.stringify(await response.json())).not.toContain('private DB detail');
   }
 });
 it('does not return author-only data to a student or an unselected account',async()=>{
   for(const role of ['student',null]){
     transaction.classroomRole.mockResolvedValue(role?[{role}]:[]);
     expect((await (await list(req('/api/exams'))).json()).exams).toEqual([]);
     db.findUnique.mockResolvedValue({...paper,isPublic:false});
     expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(403);
   }
 });
 it('distinguishes valid empty list or confirmed miss from corrupt exam content',async()=>{
   db.findMany.mockResolvedValue([]);db.findUnique.mockResolvedValue(null);
   expect((await (await list(req('/api/exams'))).json()).exams).toEqual([]);
   expect(await examService.getExam('paper')).toBeNull();
   expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(404);
   db.findUnique.mockResolvedValue({...paper,questionsJson:'not-json'});
   expect((await detail(req('/api/exams/paper'),{params:{id:'paper'}})).status).toBe(503);
 });
});
