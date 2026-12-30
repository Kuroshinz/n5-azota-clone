import {learnerHeaders} from './fixtures/signedLearner';
import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {POST} from '@/app/api/submissions/route';
import {examService} from '@/server/examService';
import type {Exam} from '@/types/exam';
describe('Untrusted monitoring telemetry',()=>{
 it('keeps answers and grade even for malformed or malicious telemetry, marking incomplete',async()=>{
  const exam:Exam={id:crypto.randomUUID(),title:'QA telemetry',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),isPublic:true,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
  await examService.saveExam(exam);
  const attemptId=crypto.randomUUID();
  const request=(report:unknown)=>POST(new NextRequest('http://localhost/api/submissions',{method:'POST',headers:learnerHeaders(),body:JSON.stringify({examId:exam.id,attemptId,answers:{1:'A'},proctoringReport:report})}));
  const r=await request({outScreenCount:2,fullscreenExitCount:'not a number',totalOutDurationSeconds:4,events:[{type:'blur',timestamp:123,details:'QA'},{type:'blur',timestamp:123,details:{evil:true}}]});
  expect(r.status).toBe(200);const sub=(await r.json()).submission;
  expect(sub.score).toBe(10);expect(sub.answers).toEqual({1:'A'});
  expect(sub.proctoringReport).toEqual({outScreenCount:2,fullscreenExitCount:0,totalOutDurationSeconds:4,events:[{type:'blur',timestamp:123,details:'QA'}],telemetryIncomplete:true});
  const retry=(await (await request(null)).json()).submission;expect(retry).toEqual(sub);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
});

import {normalizeProctoringReport,readProctoringReport} from '@/server/proctoringPayload';
it('preserves valid telemetry and marks corrupt, truncated and missing historical JSON without throwing',()=>{
 const good={outScreenCount:2,fullscreenExitCount:1,totalOutDurationSeconds:3.5,events:[{type:'out_screen',timestamp:123,details:'QA'}]};
 expect(readProctoringReport(JSON.stringify(good))).toEqual(good);
 for(const raw of ['null','{','[]','"string"','{}'])expect(readProctoringReport(raw)).toMatchObject({telemetryIncomplete:true,events:[]});
 const clipped=normalizeProctoringReport({...good,events:[{type:'blur',timestamp:123,details:'x'.repeat(800)}]});
 expect(clipped.telemetryIncomplete).toBe(true);expect(clipped.events[0].details).toHaveLength(512);
 expect(normalizeProctoringReport(clipped)).toEqual(clipped);
});
