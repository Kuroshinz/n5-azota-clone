import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
const db=vi.hoisted(()=>({findMany:vi.fn(),findUnique:vi.fn(),exam:vi.fn()}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:{submission:{findMany:db.findMany,findUnique:db.findUnique},exam:{findUnique:db.exam}}}));
let actor={userId:'student',role:'USER',fullName:'QA'};
vi.mock('@/server/authService',()=>({getAuthUser:async()=>actor,isAdminOrOwner:()=>actor.role==='ADMIN'}));
import { examService } from '@/server/examService';
import { GET as list } from '@/app/api/submissions/route';
import { GET as detail } from '@/app/api/submissions/[id]/route';
import { GET as board } from '@/app/api/exams/[id]/leaderboard/route';
const req=(suffix:string)=>new NextRequest('http://localhost'+suffix);
const paper={id:'paper',title:'QA',authorId:'teacher',durationMinutes:20,totalQuestions:1,questionsJson:'[]',settingsJson:'{}',isPublic:true,createdAt:new Date(),author:null,_count:{submissions:0}};
const row={id:'sub',examId:'paper',userId:'student',studentName:'QA',studentPhone:null,score:8,totalScore:10,answersJson:'{}',proctoringReportJson:'{}',submittedAt:new Date(),user:null};
beforeEach(()=>{vi.resetAllMocks();actor={userId:'student',role:'USER',fullName:'QA'};db.exam.mockResolvedValue(paper);db.findMany.mockResolvedValue([row]);db.findUnique.mockResolvedValue(row);});
describe('Verified submission reads',()=>{
 it('scopes student history in the database and allows full paper list only to managers',async()=>{
   expect((await list(req('/api/submissions?myHistory=true'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({userId:'student'});
   expect((await list(req('/api/submissions?examId=paper'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({examId:'paper',userId:'student'});
   actor={userId:'teacher',role:'USER',fullName:'QA Teacher'};
   expect((await list(req('/api/submissions?examId=paper'))).status).toBe(200);
   expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({examId:'paper'});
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
