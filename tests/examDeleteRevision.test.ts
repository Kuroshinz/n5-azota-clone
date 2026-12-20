import {describe,expect,it} from 'vitest';
import {NextRequest} from 'next/server';
import {DELETE} from '@/app/api/exams/[id]/route';
import {examService} from '@/server/examService';
import {ExamEditConflict} from '@/server/examVersion';
import {authService} from '@/server/authService';
import type {Exam} from '@/types/exam';
const actor='qa-delete-revision',token=authService.createToken({userId:actor,role:'USER',fullName:'QA Delete'});
const fixture=async()=>{
 const e:Exam={id:crypto.randomUUID(),title:'QA Delete',authorId:actor,isPublic:false,durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),questions:[{id:1,rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 await examService.saveExam(e);return (await examService.getExam(e.id))!;
};
const remove=(id:string,revision?:string)=>DELETE(new NextRequest('http://localhost/api/exams/'+id,{method:'DELETE',headers:{authorization:'Bearer '+token,...revision!==undefined?{'x-exam-edit-revision':revision}:{}}}),{params:{id}});
describe('exam deletion confirmation revision',()=>{
 it('rejects a stale teacher confirmation after metadata changes and preserves the paper',async()=>{
  const original=await fixture();await examService.saveExam({...original,title:'Changed since confirmation'},{expected:original});
  const response=await remove(original.id,original.editRevision);expect(response.status).toBe(409);expect((await response.json()).code).toBe('EXAM_EDIT_CONFLICT');
  expect((await examService.getExam(original.id))?.title).toBe('Changed since confirmation');
 });
 it('rejects malformed header without deletion',async()=>{
  const e=await fixture();expect((await remove(e.id,'invalid')).status).toBe(400);expect(await examService.getExam(e.id)).not.toBeNull();
 });
 it('accepts confirmed current empty revision and preserves legacy clients',async()=>{
  const e=await fixture();expect((await remove(e.id,e.editRevision)).status).toBe(200);expect(await examService.getExam(e.id)).toBeNull();
  const old=await fixture();expect((await remove(old.id)).status).toBe(200);
 });
 it('rechecks snapshot inside service even without request header',async()=>{
  const e=await fixture();await examService.saveExam({...e,authorId:'new-owner'},{expected:e});
  await expect(examService.deleteExam(e.id,e.editRevision)).rejects.toBeInstanceOf(ExamEditConflict);
  expect((await examService.getExam(e.id))?.authorId).toBe('new-owner');
 });
});
