import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {rowEditRevision} from '@/server/examVersion';
import {PATCH,POST,PUT} from '@/app/api/admin/exams/route';
import {PUT as teacherPut} from '@/app/api/exams/[id]/route';
import {POST as fullPost} from '@/app/api/exams/route';
const db=vi.hoisted(()=>({$transaction:vi.fn(),$queryRaw:vi.fn(),exam:{findMany:vi.fn(),updateMany:vi.fn(),update:vi.fn()},user:{findUnique:vi.fn()},getExam:vi.fn(),saveExam:vi.fn()}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential({userId:'owner',role:'OWNER'},'fake'),isAdminOrOwner:()=>true}));
vi.mock('@/server/examService',()=>({examService:{getExam:db.getExam,saveExam:db.saveExam}}));
const questions=[{id:1,content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}];
const fixture=(id:string)=>({id,title:'QA '+id,durationMinutes:20,totalQuestions:1,authorId:'owner',isPublic:false,createdAt:new Date('2026-12-20T00:00:00Z'),questionsJson:JSON.stringify(questions),settingsJson:'{"showResultAfterSubmit":"hidden","pinDigest":"fixture"}'});
const one=fixture('one'),two=fixture('two');
const invalid={...one,questionsJson:'[]',totalQuestions:0};
const toExam=(r:typeof one)=>({...r,questions:JSON.parse(r.questionsJson),settings:{showResultAfterSubmit:'hidden'},createdAt:r.createdAt.toISOString(),editRevision:rowEditRevision(r)});
const rev=(r:typeof one)=>({id:r.id,revision:rowEditRevision(r)});
const req=(method:string,body:unknown,url='http://localhost/api/admin/exams')=>new NextRequest(url,{method,body:JSON.stringify(body)});
const patch=(data:unknown)=>PATCH(req('PATCH',data));
const bulk=(isPublic:boolean,revisions:unknown)=>POST(req('POST',{action:'bulk_visibility',examIds:['one','two'],isPublic,editRevisions:revisions}));
beforeEach(()=>{
 vi.resetAllMocks();db.$transaction.mockImplementation(async fn=>fn(db));db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'}]);db.exam.findMany.mockResolvedValue([one]);db.exam.updateMany.mockResolvedValue({count:1});db.exam.update.mockResolvedValue({...one,isPublic:true});db.getExam.mockResolvedValue(toExam(one));db.saveExam.mockResolvedValue(toExam(one));
});
describe('confirmed publication and visibility',()=>{
 it('rejects stale single visibility before changing the paper',async()=>{
  db.exam.findMany.mockResolvedValue([{...one,title:'Changed'}]);
  const res=await patch({examId:'one',isPublic:true,editRevision:rowEditRevision(one)});
  expect(res.status).toBe(409);expect((await res.json()).code).toBe('EXAM_EDIT_CONFLICT');expect(db.exam.update).not.toHaveBeenCalled();expect(db.exam.updateMany).not.toHaveBeenCalled();
 });
 it('refuses legacy malformed paper publication but permits hiding it',async()=>{
  db.exam.findMany.mockResolvedValue([invalid]);
  expect((await patch({examId:'one',isPublic:true})).status).toBe(400);expect(db.exam.updateMany).not.toHaveBeenCalled();expect(db.exam.update).not.toHaveBeenCalled();
  expect((await patch({examId:'one',isPublic:false})).status).toBe(200);
 });
 it('refuses stale sibling or malformed sibling in bulk without any visibility change',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'},{id:'two'}]);
  db.exam.findMany.mockResolvedValue([one,{...two,title:'Changed'}]);
  expect((await bulk(true,[rev(one),rev(two)])).status).toBe(409);expect(db.exam.updateMany).not.toHaveBeenCalled();
  db.exam.findMany.mockResolvedValue([one,{...two,questionsJson:'[]'}]);
  expect((await bulk(true,[rev(one),rev({...two,questionsJson:'[]'})])).status).toBe(400);expect(db.exam.updateMany).not.toHaveBeenCalled();
 });
 it('requires all confirmed revisions and rejects malformed revision values',async()=>{
  expect((await bulk(true,[rev(one)])).status).toBe(400);
  expect((await patch({examId:'one',isPublic:true,editRevision:'x'})).status).toBe(400);
  expect(db.$transaction).not.toHaveBeenCalled();
 });
 it('publishes validated current rows atomically with only visibility changed',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'},{id:'two'}]);db.exam.findMany.mockResolvedValue([one,two]);db.exam.updateMany.mockResolvedValue({count:2});
  expect((await bulk(true,[rev(one),rev(two)])).status).toBe(200);
  expect(db.$queryRaw.mock.calls[0][0].sql).toContain('FOR UPDATE');
  expect(db.exam.updateMany).toHaveBeenCalledWith({where:{id:{in:['one','two']}},data:{isPublic:true}});
 });
 it('rejects publication of stored invalid paper through metadata-only admin or teacher PUT and legacy full POST',async()=>{
  const exam=toExam(invalid);db.getExam.mockResolvedValue(exam);
  for(const response of [
   await PUT(req('PUT',{examId:'one',isPublic:true,editRevision:exam.editRevision})),
   await teacherPut(req('PUT',{isPublic:true,editRevision:exam.editRevision},'http://localhost/api/exams/one'),{params:{id:'one'}}),
   await fullPost(req('POST',{exam:{...exam,isPublic:true}},'http://localhost/api/exams')),
  ])expect(response.status).toBe(400);
  expect(db.saveExam).not.toHaveBeenCalled();
 });
 it('can hide an invalid historic exam despite publication validation',async()=>{
  const exam={...toExam(invalid),isPublic:true};db.getExam.mockResolvedValue(exam);
  expect((await PUT(req('PUT',{examId:'one',isPublic:false,editRevision:exam.editRevision}))).status).toBe(200);
 });
});
