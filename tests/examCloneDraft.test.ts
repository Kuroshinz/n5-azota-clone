import {describe,expect,it} from 'vitest';
import {NextRequest} from 'next/server';
import {POST as clone} from '@/app/api/exams/[id]/route';
import {examService} from '@/server/examService';
import {authService} from '@/server/authService';
import {ExamEditConflict} from '@/server/examVersion';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '@/types/exam';
const actor='qa-clone-draft',token=authService.createToken({userId:actor,role:'USER',fullName:'QA Clone'});
const request=(id:string,body:unknown)=>clone(new NextRequest('http://localhost/api/exams/'+id,{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify(body)}),{params:{id}});
const fixture=async()=>{
 const exam:Exam={id:crypto.randomUUID(),title:'QA Clone Source',authorId:actor,isPublic:true,durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),questions:[{id:1,rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}],settings:{...DEFAULT_EXAM_SETTINGS,startTime:'2026-12-18T05:00:00Z',endTime:'2026-12-18T06:00:00Z',password:'qa-pin',showResultAfterSubmit:'hidden'}};
 await examService.saveExam(exam);
 return (await examService.getExam(exam.id))!;
};
describe('safe whole-paper cloning',()=>{
 it('creates a private separate draft with no old schedule or submissions and keeps PIN and hidden policy',async()=>{
  const original=await fixture();const response=await request(original.id,{action:'clone'});
  expect(response.status).toBe(200);const {exam}=await response.json();
  expect(exam.id).toMatch(/^exam-[a-f0-9-]{36}$/);
  expect(exam).toMatchObject({isPublic:false,authorId:actor,title:original.title+' (Bản sao)',submissionCount:0,questions:original.questions,settings:{showResultAfterSubmit:'hidden',password:'••••••••'}});
  expect(exam.settings.startTime).toBeUndefined();expect(exam.settings.endTime).toBeUndefined();
  expect(exam.editRevision).not.toBe(original.editRevision);
  expect((await examService.getExam(original.id))?.editRevision).toBe(original.editRevision);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
 it.each([null,[],{title:23},{title:'  '},{action:'unexpected'}])('refuses malformed clone body %j',async body=>{
  const source=await fixture();expect((await request(source.id,body)).status).toBe(400);
 });
 it('refuses stale source revision without saving a new copy',async()=>{
  const source=await fixture();await examService.saveExam({...source,title:'Source changed'},{expected:source});
  const draft={...source,id:crypto.randomUUID(),isPublic:false};
  await expect(examService.saveExam(draft,{source:source.id,sourceRevision:source.editRevision,createOnly:true})).rejects.toBeInstanceOf(ExamEditConflict);
  expect(await examService.getExam(draft.id)).toBeNull();
 });
});
