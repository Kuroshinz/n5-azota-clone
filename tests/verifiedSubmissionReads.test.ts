import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
import {rememberCredential} from '@/server/sessionAuthority';
const db=vi.hoisted(()=>({findMany:vi.fn(),findUnique:vi.fn(),exam:vi.fn()}));
const transaction=vi.hoisted(()=>({run:vi.fn(),lock:vi.fn()}));
const models=vi.hoisted(()=>()=>({submission:{findMany:db.findMany,findUnique:db.findUnique},exam:{findUnique:db.exam},$queryRaw:transaction.lock}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:{...models(),$transaction:transaction.run}}));
let actor={userId:'student',role:'USER',fullName:'QA'};
vi.mock('@/server/authService',()=>({getAuthUser:async()=>rememberCredential(actor,'qa-old'),isAdminOrOwner:(u:any)=>u?.role==='ADMIN'}));
import { examService } from '@/server/examService';
import { GET as list } from '@/app/api/submissions/route';
import { GET as detail } from '@/app/api/submissions/[id]/route';
import { GET as board } from '@/app/api/exams/[id]/leaderboard/route';
const req=(suffix:string,expected?:string)=>new NextRequest('http://localhost'+suffix,{headers:expected===undefined?{}:{'x-zenox-expected-user':expected}});
const paper={id:'paper',title:'QA',authorId:'teacher',durationMinutes:20,totalQuestions:1,questionsJson:'[]',settingsJson:'{}',isPublic:true,createdAt:new Date(),author:null,_count:{submissions:0}};
const row={id:'sub',examId:'paper',userId:'student',studentName:'QA',studentPhone:null,score:8,totalScore:10,answersJson:'{}',proctoringReportJson:'{}',submittedAt:new Date(),user:null};
beforeEach(()=>{vi.resetAllMocks();actor={userId:'student',role:'USER',fullName:'QA'};transaction.run.mockImplementation(fn=>fn(models()));transaction.lock.mockImplementation(()=>[{id:actor.userId,role:actor.role,phone:'QA',passwordHash:'qa-old'}]);db.exam.mockResolvedValue(paper);db.findMany.mockResolvedValue([row]);db.findUnique.mockResolvedValue(row);});
describe('Verified submission reads',()=>{
 it('blocks list, detail, and leaderboard on a changed credential before reading data',async()=>{
  transaction.lock.mockResolvedValue([{id:'student',role:'USER',phone:'QA',passwordHash:'qa-new'}]);
  for(const response of [await list(req('/api/submissions?myHistory=true')),await detail(req('/api/submissions/sub'),{params:{id:'sub'}}),await board(req('/api/exams/paper/leaderboard'),{params:{id:'paper'}})]){
    expect(response.status).toBe(401);expect((await response.json()).code).toBe('AUTH_SESSION_INVALID');
  }
  expect(db.findMany).not.toHaveBeenCalled();expect(db.findUnique).not.toHaveBeenCalled();expect(db.exam).not.toHaveBeenCalled();
 });
 it('does not retain stale manager access after demotion',async()=>{
  actor={userId:'other',role:'ADMIN',fullName:'QA'};transaction.lock.mockResolvedValue([{id:'other',role:'USER',phone:'QA',passwordHash:'qa-old'}]);
  db.exam.mockResolvedValue({...paper,isPublic:false});
  expect((await detail(req('/api/submissions/sub'),{params:{id:'sub'}})).status).toBe(403);
  expect((await board(req('/api/exams/paper/leaderboard'),{params:{id:'paper'}})).status).toBe(403);
  expect((await list(req('/api/submissions?examId=paper'))).status).toBe(200);
  expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({examId:'paper',userId:'other'});
 });

 it('scopes student history in the database and allows full paper list only to managers',async()=>{
   expect((await list(req('/api/submissions?myHistory=true'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({userId:'student'});
   expect((await list(req('/api/submissions?examId=paper'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({examId:'paper',userId:'student'});
   actor={userId:'teacher',role:'USER',fullName:'QA Teacher'};
   expect((await list(req('/api/submissions?examId=paper'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({examId:'paper'});
 });
 it('fails closed before retrieving paper or rows for a different valid account',async()=>{
   actor={userId:'other',role:'ADMIN',fullName:'QA Other'};
   for(const path of ['/api/submissions?myHistory=true','/api/submissions?examId=paper&includePaper=true']){
     const response=await list(req(path,'teacher'));expect(response.status).toBe(409);
     const body=await response.json();expect(body.code).toBe('EXAM_EDITOR_IDENTITY_CHANGED');
     expect(body).not.toHaveProperty('exam');expect(body).not.toHaveProperty('submissions');
     expect(response.headers.get('cache-control')).toContain('no-store');
   }
   expect(db.exam).not.toHaveBeenCalled();expect(db.findMany).not.toHaveBeenCalled();
 });
 it('returns an authoritative paper only with an explicitly requested manager gradebook',async()=>{
   const path='/api/submissions?examId=paper&includePaper=true';
   const denied=await list(req(path,'student'));expect(denied.status).toBe(403);
   expect(await denied.json()).not.toHaveProperty('exam');expect(db.findMany).not.toHaveBeenCalled();
   actor={userId:'teacher',role:'USER',fullName:'QA Teacher'};
   const response=await list(req(path,'teacher'));expect(response.status).toBe(200);
   const body=await response.json();expect(body.exam.id).toBe('paper');expect(body.examVersion).toEqual(expect.any(String));
   expect(body.isAuthor).toBe(true);expect(body.submissions).toHaveLength(1);
   expect(transaction.run.mock.calls.at(-1)?.[1]).toEqual({isolationLevel:'RepeatableRead'});
   expect(await (await list(req('/api/submissions?examId=paper'))).json()).not.toHaveProperty('exam');
   expect((await list(req('/api/submissions?myHistory=true&includePaper=true'))).status).toBe(400);
 });
 it('does not convert database outages into empty lists or false missing results',async()=>{
   db.findMany.mockRejectedValue(new Error('secret DB connection detail'));
   db.findUnique.mockRejectedValue(new Error('secret DB connection detail'));
   for(const response of [
     await list(req('/api/submissions?myHistory=true')),
     await list(req('/api/submissions?examId=paper')),
     await detail(req('/api/submissions/sub'),{params:{id:'sub'}}),
     await board(req('/api/exams/paper/leaderboard'),{params:{id:'paper'}}),
   ]){
     expect(response.status).toBe(503);
     expect(response.headers.get('cache-control')).toContain('no-store');
     const data=await response.json();expect(data.success).toBe(false);expect(JSON.stringify(data)).not.toContain('secret DB');
   }
 });
 it('distinguishes successful empty reads from missing submission',async()=>{
   db.findMany.mockResolvedValue([]);db.findUnique.mockResolvedValue(null);
   const result=await list(req('/api/submissions?myHistory=true'));expect(result.status).toBe(200);expect((await result.json()).submissions).toEqual([]);
   expect(await examService.getSubmission('sub')).toBeNull();
   expect((await detail(req('/api/submissions/sub'),{params:{id:'sub'}})).status).toBe(404);
 });
});
