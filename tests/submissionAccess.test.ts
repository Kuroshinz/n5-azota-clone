import {describe,it,expect} from 'vitest';
import {examService} from '../src/server/examService';
import {issue} from '../src/server/examPin';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '../src/types/exam';
const create=async(isPublic=true,password?:string)=>{
 const exam:Exam={id:crypto.randomUUID(),title:'QA access',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),authorId:'qa-owner',isPublic,settings:{...DEFAULT_EXAM_SETTINGS,password},questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'}]};
 await examService.saveExam(exam);return exam;
};
const submit=(exam:Exam,access:{manager:boolean;ticket?:unknown},userId:string|null=null,attemptId=crypto.randomUUID())=>examService.submitExam({examId:exam.id,userId,attemptId,answers:{1:'A'},studentName:'QA',proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}},{durable:true,access});
describe('Submission access at grading',()=>{
 it('refuses a newly private paper at the service boundary, but permits its manager',async()=>{
  const exam=await create(false);
  await expect(submit(exam,{manager:false})).rejects.toMatchObject({code:'EXAM_ACCESS_CHANGED'});
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  expect((await submit(exam,{manager:false},exam.authorId!)).score).toBe(10);
 });
 it('refuses stale PIN tickets, leaving no grade; current ticket works',async()=>{
  const exam=await create(true,'qa-initial-pin');
  const ticket=await issue(exam.id,'qa-initial-pin');expect(ticket).toBeTruthy();
  await examService.saveExam({...exam,settings:{...exam.settings!,password:'qa-current-pin'}});
  await expect(submit(exam,{manager:false,ticket})).rejects.toMatchObject({code:'EXAM_ACCESS_CHANGED'});
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  expect((await submit(exam,{manager:false,ticket:await issue(exam.id,'qa-current-pin')})).score).toBe(10);
 });
});
