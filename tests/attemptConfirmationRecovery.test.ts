import {afterEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {middleware} from '@/middleware';
import {POST as recover} from '@/app/api/submissions/recover/route';
import {POST as submit} from '@/app/api/submissions/route';
import {POST as startAttempt} from '@/app/api/exams/[id]/attempt/route';
import {examService} from '@/server/examService';
import {examVersion} from '@/server/examVersion';
import {authService} from '@/server/authService';
import {pendingDraftProof} from '@/utils/attemptDraft';
import type {Exam} from '@/types/exam';
const now=Date.parse('2026-12-20T04:00:00Z');
const fixture=async()=>{
 const exam:Exam={id:crypto.randomUUID(),title:'QA recovery',durationMinutes:1,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{shuffleQuestions:false,shuffleOptions:false,enableProctoring:false,maxViolations:3,showResultAfterSubmit:'hidden',startTime:new Date(now-1000).toISOString(),endTime:new Date(now+60000).toISOString()},questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 await examService.saveExam(exam);return exam;
};
const request=(body:object,token?:string)=>new NextRequest('http://localhost/api/submissions/recover',{method:'POST',headers:token?{authorization:'Bearer '+token}:{},body:JSON.stringify(body)});
const clock=(value:number)=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(value);};
afterEach(()=>vi.useRealTimers());
it('lets a guest reach only the signed-proof POST while blocking cross-site requests',()=>{
 expect(middleware(request({})).headers.get('x-middleware-next')).toBe('1');
 expect(middleware(new NextRequest('http://localhost/api/submissions/recover',{method:'POST',headers:{'sec-fetch-site':'cross-site'}})).status).toBe(403);
 expect(middleware(new NextRequest('http://localhost/api/submissions/recover/anything',{method:'POST'})).status).toBe(401);
});
describe('Read-only confirmation of an already submitted signed attempt',()=>{
 it('returns only the existing submission ID after expiry and access revocation; no new grade',async()=>{
  clock(now);const exam=await fixture();
  const account=authService.createToken({userId:'qa-recover-account',role:'USER',fullName:'QA'});
  const other=authService.createToken({userId:'qa-recover-other',role:'USER',fullName:'QA'});
  const version=examVersion(exam),attemptId=crypto.randomUUID();
  const leaseRes=await startAttempt(request({attemptId,examVersion:version,expectedUserId:'qa-recover-account'},account),{params:{id:exam.id}});
  expect(leaseRes.status).toBe(200);const lease=await leaseRes.json();
  const body={examId:exam.id,attemptId,examVersion:version,attemptToken:lease.attemptToken,expectedUserId:'qa-recover-account'};
  expect((await recover(request(body,account))).status).toBe(404);
  const submitted=await submit(request({...body,answers:{1:'A'}},account));expect(submitted.status).toBe(200);
  const id=(await submitted.json()).submission.id;
  clock(now+120000);
  await examService.saveExam({...exam,isPublic:false});
  const found=await recover(request(body,account));expect(found.status).toBe(200);
  expect(await found.json()).toEqual({success:true,submissionId:id});expect(found.headers.get('cache-control')).toContain('no-store');
  for(const token of [undefined,other])expect((await recover(request(body,token))).status).toBe(403);
  for(const override of [{attemptId:crypto.randomUUID()},{examVersion:'f'.repeat(64)},{attemptToken:lease.attemptToken.slice(0,-1)+(lease.attemptToken.endsWith('0')?'1':'0')}]){
   expect((await recover(request({...body,...override},account))).status).toBe(403);
  }
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
 it('supports a signed guest attempt and never creates a submission via recovery',async()=>{
  clock(now);const exam=await fixture(),version=examVersion(exam),attemptId=crypto.randomUUID();
    expect((await startAttempt(request({attemptId,examVersion:version,expectedUserId:null}),{params:{id:exam.id}})).status).toBe(401);
    const {issueAttempt}=await import('@/server/examAttempt');
    const lease=issueAttempt({attemptId,examId:exam.id,userId:null,examVersion:version},exam.settings,exam.durationMinutes);
  const body={examId:exam.id,attemptId,examVersion:version,attemptToken:lease.attemptToken,expectedUserId:null};
  clock(now+120000);
  expect((await recover(request(body))).status).toBe(404);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
 it('extracts only pending proof, even with corrupt answers, never from an ordinary draft',()=>{
  const proof={attemptId:crypto.randomUUID(),examVersion:'a'.repeat(64),attemptToken:'1760000000000.1760000060000.'+'b'.repeat(64)};
  expect(pendingDraftProof(JSON.stringify({...proof,submitted:true,answers:'damaged'}))).toEqual(proof);
  for(const raw of [null,'{bad',JSON.stringify({...proof,submitted:false}),JSON.stringify({...proof,submitted:true,attemptToken:'bad'})])expect(pendingDraftProof(raw)).toBeNull();
 });
});
