import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {POST as publish} from '@/app/api/exams/route';
import {PUT as update} from '@/app/api/exams/[id]/route';
import {examService} from '@/server/examService';
import {authService} from '@/server/authService';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '@/types/exam';
import {examSettingsError,mergeExamSettings} from '@/utils/examSettings';

const actor='qa-settings-patch',token=authService.createToken({userId:actor,role:'USER',fullName:'QA Teacher'});
const req=(url:string,body:unknown,method='PUT')=>new NextRequest('http://localhost'+url,{method,headers:{authorization:'Bearer '+token},body:JSON.stringify(body)});
const startTime='2026-12-20T01:00:00Z',endTime='2026-12-20T10:00:00Z';
const fixture=async()=>{
 const exam:Exam={id:crypto.randomUUID(),title:'QA Settings Patch',durationMinutes:20,totalQuestions:1,authorId:actor,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}],settings:{...DEFAULT_EXAM_SETTINGS,showResultAfterSubmit:'hidden',startTime,endTime}};
 await examService.saveExam(exam);return exam;
};
describe('Exam settings patch boundary',()=>{
 it('validates known settings values, including the merged schedule',()=>{
  for(const patch of [{showResultAfterSubmit:'typo'},{enableProctoring:'false'},{shuffleOptions:1},{maxViolations:-1},{maxViolations:1.5},{password:123},{pinDigest:'fake'},{removePin:'yes'}])expect(examSettingsError(patch)).not.toBeNull();
  expect(examSettingsError(mergeExamSettings({...DEFAULT_EXAM_SETTINGS,endTime},{startTime:'2026-12-20T11:00:00Z'}))).not.toBeNull();
 });
 it('merges a partial update without revealing prior hidden results or clearing bounds; explicit empty clears',async()=>{
  const exam=await fixture(),url='/api/exams/'+exam.id;
  const put=(body:object)=>update(req(url,body),{params:{id:exam.id}});
  expect((await put({settings:{shuffleOptions:true}})).status).toBe(200);
  const changed=await examService.getExam(exam.id);
  expect(changed?.settings).toMatchObject({showResultAfterSubmit:'hidden',startTime,endTime,shuffleOptions:true});
  for(const settings of [{startTime:'2026-12-20T11:00:00Z'},{showResultAfterSubmit:'oops'},{enableProctoring:'false'},{maxViolations:-1}]){
   expect((await put({settings})).status).toBe(400);expect((await examService.getExam(exam.id))?.editRevision).toBe(changed?.editRevision);
  }
  expect((await put({settings:{startTime:''}})).status).toBe(200);
  expect((await examService.getExam(exam.id))?.settings).toMatchObject({showResultAfterSubmit:'hidden',startTime:'',endTime});
 });
 it('full republish with valid edit revision preserves omitted settings; invalid new configuration creates nothing',async()=>{
  const exam=await fixture(),original=(await examService.getExam(exam.id))!;
  const res=await publish(req('/api/exams',{publish:true,exam:{...original,settings:{shuffleQuestions:true}}},'POST'));
  expect(res.status).toBe(200);
  expect((await examService.getExam(exam.id))?.settings).toMatchObject({showResultAfterSubmit:'hidden',startTime,endTime,shuffleQuestions:true});
  const id=crypto.randomUUID();
  expect((await publish(req('/api/exams',{publish:true,exam:{...exam,id,settings:{showResultAfterSubmit:'typo'}}},'POST'))).status).toBe(400);
  expect(await examService.getExam(id)).toBeNull();
 });
});
