import {learnerHeaders} from './fixtures/signedLearner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '../src/app/api/exams/[id]/route';
import { POST } from '../src/app/api/submissions/route';
import { POST as startAttempt } from '../src/app/api/exams/[id]/attempt/route';
import { SUBMIT_GRACE_MS } from '../src/server/examAttempt';
import { examService } from '../src/server/examService';
import { authService } from '../src/server/authService';
import { DEFAULT_EXAM_SETTINGS, type Exam } from '../src/types/exam';

const start=Date.parse('2026-12-18T01:00:00Z'),end=start+60_000;
const teacher='qa-schedule-owner';
const create=async()=>{
 const exam:Exam={id:crypto.randomUUID(),authorId:teacher,title:'QA schedule',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),isPublic:true,settings:{...DEFAULT_EXAM_SETTINGS,startTime:new Date(start).toISOString(),endTime:new Date(end).toISOString()},questions:[{id:1,type:'multiple_choice',content:'QA secret question',rawText:'QA',score:10,options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'}]};
 await examService.saveExam(exam);
 return exam;
};
const req=(exam:Exam,body?:object,token?:string)=>new NextRequest('http://localhost/api/exams/'+exam.id,{method:body?'POST':'GET',headers:token?{Authorization:'Bearer '+token}:learnerHeaders(),...(body?{body:JSON.stringify(body)}:{})});
const get=(exam:Exam,token?:string)=>GET(req(exam,undefined,token),{params:{id:exam.id}});
const submit=(exam:Exam,attemptId=crypto.randomUUID(),extra:object={},token?:string)=>POST(req(exam,{examId:exam.id,attemptId,answers:{1:'A'},studentName:'QA',...extra},token));
const clock=(now:number)=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now)};
afterEach(()=>vi.useRealTimers());
describe('Server exam schedule',()=>{
 it('does not release questions or accept a new submission before open or after close',async()=>{
  const exam=await create();
  for(const [now,code] of [[start-1,'EXAM_NOT_STARTED'],[end+1,'EXAM_ENDED']] as const){
   clock(now);
   const response=await get(exam);expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({success:true,scheduleBlocked:code,exam:{questions:[]}});
   const sub=await submit(exam);expect(sub.status).toBe(409);
   expect(await sub.json()).toMatchObject({success:false,code});
  }
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
 it('accepts a submission at the allowed boundary and returns the same grade after closing',async()=>{
  const exam=await create();clock(start);
  const id=crypto.randomUUID();const prior=await submit(exam,id);
  expect(prior.status).toBe(200);const first=(await prior.json()).submission;
  clock(end+60_000);
  const retry=await submit(exam,id,{answers:{1:'B'}});
  expect(retry.status).toBe(200);
  expect((await retry.json()).submission).toMatchObject({id:first.id,score:10});
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
 it('allows author preview but not an official out-of-window grade',async()=>{
  const exam=await create();clock(start-1);
  const token=authService.createToken({userId:teacher,role:'USER',fullName:'QA'});
  expect((await (await get(exam,token)).json()).exam.questions).toHaveLength(1);
  expect((await submit(exam,crypto.randomUUID(),{isPreview:true},token)).status).toBe(200);
  expect((await submit(exam,crypto.randomUUID(),{},token)).status).toBe(409);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
 it('binds signed attempts and caps them at the scheduled end, including bounded auto-submit grace',async()=>{
  const exam=await create();clock(start+1000);
  const version=(await (await get(exam)).json()).examVersion;
  const id=crypto.randomUUID();
  const request=await startAttempt(req(exam,{attemptId:id,examVersion:version}),{params:{id:exam.id}});
  expect(request.status).toBe(200);
  const lease=await request.json();
  expect(lease.deadline).toBe(end);
  const extra={examVersion:version,attemptToken:lease.attemptToken};
  const altered=lease.attemptToken.slice(0,-1)+(lease.attemptToken.endsWith('0')?'1':'0');
  expect((await submit(exam,id,{...extra,attemptToken:altered})).status).toBe(409);
  expect((await submit(exam,crypto.randomUUID(),extra)).status).toBe(409);
  const account=authService.createToken({userId:'another-qa',role:'USER',fullName:'QA'});
  expect((await submit(exam,id,extra,account)).status).toBe(409);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  clock(end+SUBMIT_GRACE_MS);
  const result=await submit(exam,id,extra);expect(result.status).toBe(200);
  clock(end+SUBMIT_GRACE_MS+1);
  expect((await submit(exam,id,extra)).status).toBe(200);
  expect((await startAttempt(req(exam,{attemptId:crypto.randomUUID(),examVersion:version}),{params:{id:exam.id}})).status).toBe(409);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
 it('does not issue or grade an attempt when the browser identity differs from the verified session',async()=>{
  const exam=await create();clock(start+1000);
  const account=authService.createToken({userId:'identity-qa',role:'USER',fullName:'QA'});
  const other=authService.createToken({userId:'other-identity-qa',role:'USER',fullName:'QA other'});
  const version=(await (await get(exam)).json()).examVersion;
  const attemptId=crypto.randomUUID();
  const attempt=(expectedUserId:string|null,token?:string)=>startAttempt(req(exam,{attemptId,examVersion:version,expectedUserId},token),{params:{id:exam.id}});
  for(const [expected,token] of [[null,account],['identity-qa',undefined],['identity-qa',other]] as const){
   const rejected=await attempt(expected,token);
   expect(rejected.status).toBe(409);expect(await rejected.json()).toMatchObject({code:'ATTEMPT_IDENTITY_CHANGED'});
  }
  const response=await attempt('identity-qa',account);
  expect(response.status).toBe(200);const lease=await response.json();
  const data={examVersion:version,attemptToken:lease.attemptToken,expectedUserId:'identity-qa'};
  for(const token of [undefined,other]){
   const rejected=await submit(exam,attemptId,data,token);
   expect(rejected.status).toBe(409);expect(await rejected.json()).toMatchObject({code:'ATTEMPT_IDENTITY_CHANGED'});
  }
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  expect((await submit(exam,attemptId,data,account)).status).toBe(200);
  expect((await submit(exam,attemptId,data,account)).status).toBe(200);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
 it('rejects stale unsubmitted tokens after the individual duration even within the overall window',async()=>{
  const exam=await create();
  exam.durationMinutes=1;
  exam.settings={...exam.settings!,endTime:new Date(start+3600000).toISOString()};
  await examService.saveExam(exam);
  clock(start);
  const version=(await (await get(exam)).json()).examVersion;
  const id=crypto.randomUUID();
  const response=await startAttempt(req(exam,{attemptId:id,examVersion:version}),{params:{id:exam.id}});
  expect(response.status).toBe(200);
  const lease=await response.json();expect(lease.deadline).toBe(start+60000);
  clock(lease.deadline+SUBMIT_GRACE_MS+1);
  const expired=await submit(exam,id,{examVersion:version,attemptToken:lease.attemptToken});
  expect(expired.status).toBe(409);
  expect(await expired.json()).toMatchObject({code:'EXAM_ATTEMPT_EXPIRED'});
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });

});
