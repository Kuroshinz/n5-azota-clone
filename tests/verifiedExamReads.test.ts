import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
const db=vi.hoisted(()=>({findMany:vi.fn(),findUnique:vi.fn()}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:{exam:db}}));
let actor:{userId:string;role:string;fullName:string}|null={userId:'teacher',role:'USER',fullName:'QA'};
vi.mock('@/server/authService',()=>({getAuthUser:async()=>actor,isAdminOrOwner:()=>actor?.role==='ADMIN'}));
import { examService } from '@/server/examService';
import { GET as list } from '@/app/api/exams/route';
import { GET as detail } from '@/app/api/exams/[id]/route';
const req=(suffix:string)=>new NextRequest('http://localhost'+suffix);
const paper={id:'paper',title:'QA',authorId:'teacher',durationMinutes:20,totalQuestions:1,questionsJson:'[]',settingsJson:'{}',isPublic:true,createdAt:new Date(),author:null,_count:{submissions:2}};
beforeEach(()=>{vi.resetAllMocks();actor={userId:'teacher',role:'USER',fullName:'QA'};db.findMany.mockResolvedValue([paper]);db.findUnique.mockResolvedValue(paper);});
describe('Verified exam reads',()=>{
 it('scopes public catalog at DB and fetches only summary fields while owner gets their own full exams',async()=>{
   let r=await list(req('/api/exams'));expect(r.status).toBe(200);expect(db.findMany.mock.calls.at(-1)?.[0].where).toEqual({authorId:'teacher'});
   expect(r.headers.get('cache-control')).toContain('no-store');
   actor=null;r=await list(req('/api/exams?public=true'));expect(r.status).toBe(200);
   const query=db.findMany.mock.calls.at(-1)?.[0];
   expect(query.where).toEqual({isPublic:true});expect(query.select.questionsJson).toBeUndefined();expect(query.select.settingsJson).toBeUndefined();
   const publicRows=(await r.json()).exams;expect(publicRows).toEqual([expect.objectContaining({id:'paper',submissionCount:2})]);expect(publicRows[0]).not.toHaveProperty('questionsJson');expect(publicRows[0]).not.toHaveProperty('authorId');
 });
 it('reports database outage as 503 instead of success with memory/empty results',async()=>{
   db.findMany.mockRejectedValue(new Error('QA private DB detail'));db.findUnique.mockRejectedValue(new Error('QA private DB detail'));
   for(const response of [await list(req('/api/exams')),await list(req('/api/exams?public=true')),await detail(req('/api/exams/paper'),{params:{id:'paper'}})]){
     expect(response.status).toBe(503);expect(response.headers.get('cache-control')).toContain('no-store');
     expect(JSON.stringify(await response.json())).not.toContain('private DB detail');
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
