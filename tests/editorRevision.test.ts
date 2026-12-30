import {learnerHeaders} from './fixtures/signedLearner';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT, POST as CLONE, DELETE } from '../src/app/api/exams/[id]/route';
import { GET as LIST, POST as PUBLISH } from '../src/app/api/exams/route';
import { authService } from '../src/server/authService';
import { examService } from '../src/server/examService';
import { issue } from '../src/server/examPin';
import { DEFAULT_EXAM_SETTINGS, type Exam } from '../src/types/exam';

const owner='qa-editor-owner';
const token=authService.createToken({userId:owner,role:'TEACHER',fullName:'QA'});
const setup=async()=>{
 const exam:Exam={id:crypto.randomUUID(),title:'Đề gốc',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),authorId:owner,isPublic:true,settings:{...DEFAULT_EXAM_SETTINGS},questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'}]};
 await examService.saveExam(exam);
 const path='http://localhost/api/exams/'+exam.id,params={params:{id:exam.id}};
 const req=(body?:object,auth=true,method='PUT')=>new NextRequest(path,{method:body?method:'GET',headers:auth?{Authorization:'Bearer '+token}:learnerHeaders(),...(body?{body:JSON.stringify(body)}:{})});
 const get=async(auth=true)=>(await GET(req(undefined,auth),params)).json();
 const put=(body:object)=>PUT(req(body),params);
 const publish=(body:object)=>PUBLISH(req({publish:true,exam:body},true,'POST'));
 return {exam,get,put,publish};
};
describe('Teacher edit revisions',()=>{
 it('returns a manager-only revision consistent across list and detail, independent of the grading version',async()=>{
  const {exam,get,put}=await setup();
  const initial=await get(),student=await get(false);
  expect(initial.exam.editRevision).toMatch(/^[a-f0-9]{64}$/);
  expect(student.exam).not.toHaveProperty('editRevision');
  const list=await (await LIST(new NextRequest('http://localhost/api/exams',{headers:{Authorization:'Bearer '+token}}))).json();
  expect(list.exams.find((x:Exam)=>x.id===exam.id).editRevision).toBe(initial.exam.editRevision);
  const updated=await put({title:'Tên mới',editRevision:initial.exam.editRevision});
  expect(updated.status).toBe(200);
  const saved=(await updated.json()).exam;
  expect(saved.editRevision).not.toBe(initial.exam.editRevision);
  expect((await get()).exam.editRevision).toBe(saved.editRevision);
  expect((await get(false)).examVersion).toBe(student.examVersion);
 });
 it('rejects stale metadata/settings and full re-publish, preserving the current record',async()=>{
  const {get,put,publish}=await setup();
  const a=(await get()).exam,b=(await get()).exam;
  expect((await put({title:'Tên đã lưu',durationMinutes:35,settings:{...a.settings,shuffleOptions:true},editRevision:a.editRevision})).status).toBe(200);
  expect((await put({title:b.title,settings:{...b.settings,enableProctoring:true},editRevision:b.editRevision})).status).toBe(409);
  expect((await publish({...b,title:'Ghi đè từ import'})).status).toBe(409);
  expect((await get()).exam).toMatchObject({title:'Tên đã lưu',durationMinutes:35,settings:{shuffleOptions:true,enableProctoring:false}});
 });
 it('does not let a retry from a create tab overwrite an existing exam without a revision',async()=>{
  const {get,publish}=await setup();
  const {editRevision,...snapshot}=(await get()).exam;
  const response=await publish({...snapshot,title:'Retry would replace'});
  expect(response.status).toBe(409);
  expect((await get()).exam.title).toBe('Đề gốc');
 });
 it('requires current revision for legacy full POST aliases, even without publish flag',async()=>{
  const {get,put}=await setup();
  const old=(await get()).exam;
  expect((await put({title:'New protected title',editRevision:old.editRevision})).status).toBe(200);
  const {editRevision,...snapshot}=old;
  const legacy=(body:object)=>PUBLISH(new NextRequest('http://localhost/api/exams',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}));
  for(const body of [{exam:snapshot},{exam:snapshot,publish:false},snapshot,{exam:old,publish:false}]){
   const res=await legacy(body);expect(res.status).toBe(409);expect((await res.json()).code).toBe('EXAM_EDIT_CONFLICT');
   expect((await get()).exam.title).toBe('New protected title');
  }
  const current=(await get()).exam;
  expect((await legacy({exam:{...current,title:'Fresh legacy edit'},publish:false})).status).toBe(200);
  expect((await get()).exam.title).toBe('Fresh legacy edit');
 });
 it('requires fresh edit revision for changed questions, but permits narrow metadata updates',async()=>{
  const {get,put}=await setup();
  const old=(await get()).exam;
  const changed=[{...old.questions[0],correctAnswer:'B'}];
  const missing=await put({questions:changed});
  expect(missing.status).toBe(409);
  expect((await missing.json()).code).toBe('EXAM_EDIT_CONFLICT');
  expect((await get()).exam.editRevision).toBe(old.editRevision);
  expect((await put({title:'Metadata only'})).status).toBe(200);
  const current=(await get()).exam;
  expect((await put({questions:changed,editRevision:old.editRevision})).status).toBe(409);
  expect((await put({questions:changed,editRevision:current.editRevision})).status).toBe(200);
  expect((await get()).exam.questions[0].correctAnswer).toBe('B');
 });
 it('legacy full update preserves omitted privacy/duration and rejects invalid question sets',async()=>{
  const {get,put}=await setup();
  expect((await put({isPublic:false,durationMinutes:17,settings:{showResultAfterSubmit:'hidden'}})).status).toBe(200);
  const current=(await get()).exam;
  const legacy=(body:object)=>PUBLISH(new NextRequest('http://localhost/api/exams',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}));
  for(const exam of [{...current,questions:[]},{...current,questions:[{...current.questions[0],correctAnswer:'D'}]},{...current,durationMinutes:0},{...current,isPublic:'false'}]){
   expect((await legacy({exam})).status).toBe(400);
   expect((await get()).exam.editRevision).toBe(current.editRevision);
  }
  const {isPublic,durationMinutes,createdAt,...snapshot}=current;
  expect((await legacy({exam:{...snapshot,title:'Legacy metadata',totalQuestions:999}})).status).toBe(200);
  expect((await get()).exam).toMatchObject({title:'Legacy metadata',isPublic:false,durationMinutes:17,createdAt,totalQuestions:1,settings:{showResultAfterSubmit:'hidden'}});
 });
 it('changes revision when a masked PIN changes, without mutating the PIN on a stale rejected save',async()=>{
  const {exam,get,put}=await setup();
  const initial=(await get()).exam;
  expect((await put({settings:{...initial.settings,password:'fake-old-pin'},editRevision:initial.editRevision})).status).toBe(200);
  const old=(await get()).exam;
  expect(old.settings.password).toBe('••••••••');
  expect((await put({settings:{...old.settings,password:'fake-current-pin'},editRevision:old.editRevision})).status).toBe(200);
  const current=(await get()).exam;
  expect(current.editRevision).not.toBe(old.editRevision);
  expect(current.settings.password).toBe(old.settings.password);
  expect((await put({settings:{...old.settings,password:'fake-stale-pin'},editRevision:old.editRevision})).status).toBe(409);
  expect(await issue(exam.id,'fake-current-pin')).toBeTruthy();
  expect(await issue(exam.id,'fake-stale-pin')).toBeNull();
 });
 it('ignores no malformed precondition, and a fresh retry can save',async()=>{
  const {get,put}=await setup();
  expect((await put({title:'bad',editRevision:'malformed'})).status).toBe(400);
  const current=(await get()).exam;
  expect(current.title).toBe('Đề gốc');
  expect((await put({title:'Đã đối chiếu',editRevision:current.editRevision})).status).toBe(200);
 });
});

describe('Editor account binding',()=>{
 it('rejects wrong-account reads and writes, allows a matching editor and legacy clients',async()=>{
  const {exam,get}=await setup();
  const current=(await get()).exam;
  const path='http://localhost/api/exams/'+exam.id,params={params:{id:exam.id}};
  const headers={Authorization:'Bearer '+token,'x-zenox-expected-user':'different-account'};
  const wrongRead=await GET(new NextRequest(path,{headers}),params);
  expect(wrongRead.status).toBe(409);
  expect(await wrongRead.json()).toMatchObject({success:false,code:'EXAM_EDITOR_IDENTITY_CHANGED'});
  const put=async(expected:string,authenticated=true)=>PUT(new NextRequest(path,{method:'PUT',
   headers:{...(authenticated?{Authorization:'Bearer '+token}:{}),'x-zenox-expected-user':expected},
   body:JSON.stringify({title:'Updated',editRevision:current.editRevision})}),params);
  for(const response of [await put('different-account'),await put(owner,false),await put('')]){
   expect(response.status).toBe(409);
   expect((await response.json()).code).toBe('EXAM_EDITOR_IDENTITY_CHANGED');
   expect((await get()).exam.title).toBe(current.title);
  }
  expect((await put(owner)).status).toBe(200);
  expect((await get()).exam.title).toBe('Updated');
 });
});

describe('Teacher workspace account binding',()=>{
 it('does not substitute a public catalog or another actor list on a stale account',async()=>{
  const {exam}=await setup();
  const path='http://localhost/api/exams';
  const headers={Authorization:'Bearer '+token,'x-zenox-expected-user':owner};
  const matching=await LIST(new NextRequest(path,{headers}));
  expect(matching.status).toBe(200);
  expect((await matching.json()).exams.some((row:Exam)=>row.id===exam.id)).toBe(true);
  for(const req of [
   new NextRequest(path,{headers:{...headers,'x-zenox-expected-user':'other'}}),
   new NextRequest(path,{headers:{'x-zenox-expected-user':owner}}),
   new NextRequest(path+'?public=true',{headers}),
  ]){
   const res=await LIST(req);expect(res.status).toBe(409);expect(await res.json()).not.toHaveProperty('exams');
  }
 });
 it('rejects wrong-actor create, clone and delete before writing; rejects stale clone revision',async()=>{
  const {exam,get,put}=await setup();const current=(await get()).exam;
  const candidate={...exam,id:crypto.randomUUID(),title:'New draft'};
  const headers={Authorization:'Bearer '+token,'x-zenox-expected-user':'other'};
  const request=(path:string,method:string,body?:object,extra?:Record<string,string>)=>new NextRequest('http://localhost/api/exams'+path,{method,headers:{...headers,...extra},...(body?{body:JSON.stringify(body)}:{})});
  const params={params:{id:exam.id}},path='/'+exam.id;
  const created=await PUBLISH(request('','POST',{exam:candidate,publish:true}));
  expect(created.status).toBe(409);expect(await examService.getExam(candidate.id)).toBeNull();
  const before=(await examService.listExams(owner)).length;
  expect((await CLONE(request(path,'POST',{action:'clone'}),params)).status).toBe(409);
  expect((await DELETE(request(path,'DELETE',undefined,{'x-exam-edit-revision':current.editRevision}),params)).status).toBe(409);
  expect((await examService.listExams(owner)).length).toBe(before);
  expect((await get()).exam.editRevision).toBe(current.editRevision);
  expect((await put({title:'Newer source',editRevision:current.editRevision})).status).toBe(200);
  const oldClone=await CLONE(request(path,'POST',{action:'clone'},{'x-zenox-expected-user':owner,'x-exam-edit-revision':current.editRevision}),params);
  expect(oldClone.status).toBe(409);expect((await oldClone.json()).code).toBe('EXAM_EDIT_CONFLICT');
  expect((await examService.listExams(owner)).length).toBe(before);
  const fresh=(await get()).exam;
  const clone=await CLONE(request(path,'POST',{action:'clone'},{'x-zenox-expected-user':owner,'x-exam-edit-revision':fresh.editRevision}),params);
  expect(clone.status).toBe(200);
  expect((await clone.json()).exam).toMatchObject({authorId:owner,isPublic:false});
 });
});
