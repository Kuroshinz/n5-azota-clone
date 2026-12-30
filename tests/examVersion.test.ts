import {learnerHeaders} from './fixtures/signedLearner';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from '../src/app/api/exams/[id]/route';
import { POST } from '../src/app/api/submissions/route';
import { authService } from '../src/server/authService';
import { examService } from '../src/server/examService';
import { type Exam } from '../src/types/exam';

const teacher = 'version-test-owner';
const token = authService.createToken({userId:teacher,role:'TEACHER',fullName:'QA'});
const setup = async () => {
  const exam: Exam = { id:crypto.randomUUID(),title:'Version test',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),authorId:teacher,isPublic:true,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'}] };
  await examService.saveExam(exam);
  const get = async () => {
    const res = await GET(new NextRequest('http://localhost/api/exams/'+exam.id,{headers:learnerHeaders()}),{params:{id:exam.id}});
    expect(res.status).toBe(200);
    return res.json();
  };
  const put = (body:unknown) => PUT(new NextRequest('http://localhost/api/exams/'+exam.id,{method:'PUT',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}),{params:{id:exam.id}});
  const submit = (version:unknown,attemptId=crypto.randomUUID(),answer='A') => POST(new NextRequest('http://localhost/api/submissions',{method:'POST',headers:learnerHeaders(),body:JSON.stringify({examId:exam.id,studentName:'QA Student',answers:{1:answer},attemptId,examVersion:version})}));
  return {exam,get,put,submit};
};

describe('Exam version integrity', () => {
  it('uses an opaque version that changes with the answer key but not title or publication policy', async () => {
    const {exam,get,put}=await setup();
    const initial=await get();
    expect(initial.examVersion).toMatch(/^[a-f0-9]{64}$/);
    expect(initial.exam.questions[0]).not.toHaveProperty('correctAnswer');
    expect((await put({title:'New title',settings:{...exam.settings,showResultAfterSubmit:'hidden'}})).status).toBe(200);
    expect((await get()).examVersion).toBe(initial.examVersion);
    expect((await put({questions:[{...exam.questions[0],correctAnswer:'B'}],editRevision:(await examService.getExam(exam.id))?.editRevision})).status).toBe(200);
    expect((await get()).examVersion).not.toBe(initial.examVersion);
  });
  it('rejects stale versions without storing a grade, allows a fresh version and idempotent retry',async()=>{
    const {exam,get,put,submit}=await setup();
    const old=(await get()).examVersion;
    expect((await put({questions:[{...exam.questions[0],correctAnswer:'B'}],editRevision:(await examService.getExam(exam.id))?.editRevision})).status).toBe(200);
    const stale=await submit(old);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({success:false,code:'EXAM_VERSION_CHANGED'});
    expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
    const attempt=crypto.randomUUID();
    const fresh=(await get()).examVersion;
    const accepted=await submit(fresh,attempt,'B');
    expect(accepted.status).toBe(200);
    const result=(await accepted.json()).submission;
    expect(result.score).toBe(10);
    const retry=await submit(fresh,attempt,'A');
    expect(retry.status).toBe(200);
    expect((await retry.json()).submission).toMatchObject({id:result.id,score:10});
    expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
  });
  it('protects stored questions on direct service saves, including imports and restore callers',async()=>{
    const {exam,get,submit}=await setup();
    expect((await submit((await get()).examVersion)).status).toBe(200);
    await expect(examService.saveExam({...exam,questions:[{...exam.questions[0],correctAnswer:'B'}]})).rejects.toThrow();
    expect((await examService.getExam(exam.id))?.questions[0].correctAnswer).toBe('A');
  });
});
