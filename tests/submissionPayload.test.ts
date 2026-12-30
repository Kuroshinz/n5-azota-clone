import {learnerHeaders} from './fixtures/signedLearner';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {POST} from '@/app/api/submissions/route';
import {examService} from '@/server/examService';
import type {Exam} from '@/types/exam';
const fixture=async()=>{
 const exam:Exam={id:crypto.randomUUID(),title:'QA payload',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),isPublic:true,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 await examService.saveExam(exam);return exam;
};
const request=(body:unknown)=>POST(new NextRequest('http://localhost/api/submissions',{method:'POST',headers:learnerHeaders(),body:JSON.stringify(body)}));
describe('Submission payload boundary',()=>{
 it('rejects malformed answers and invalid provided attempt ID without creating any grade',async()=>{
   const exam=await fixture();
   for(const body of [
     {answers:['A']},{answers:{1:42}},{answers:{1:{a:'true'}}},{answers:{1:{x:true}}},{answers:{'1e0':'A'}},
     {answers:{1:'A'},attemptId:'invalid'},{answers:{1:'A'},attemptId:'------------------------------------'},
     {answers:{1:'A'},studentName:{name:'QA'}},{answers:{1:'A'},studentPhone:123},
   ]){
     const r=await request({examId:exam.id,...body});expect(r.status).toBe(400);expect((await r.json()).code).toBe('INVALID_SUBMISSION_PAYLOAD');
   }
   expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
 it('rejects invalid JSON/body shape as bad request and keeps valid blank/partial submissions idempotent',async()=>{
   expect((await request(null)).status).toBe(400);
   expect((await POST(new NextRequest('http://localhost/api/submissions',{method:'POST',headers:learnerHeaders(),body:'{'}))).status).toBe(400);
   const exam=await fixture();const attemptId=crypto.randomUUID();
   const a=await request({examId:exam.id,attemptId,answers:{}});expect(a.status).toBe(200);const firstBody=await a.json(),first=firstBody.submission;expect(first.score).toBe(0);expect(firstBody.alreadySubmitted).toBe(false);
   const b=await request({examId:exam.id,attemptId,answers:{1:'A'}});expect(b.status).toBe(200);const retry=await b.json();expect(retry.submission.id).toBe(first.id);expect(retry.alreadySubmitted).toBe(true);
   expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
});
