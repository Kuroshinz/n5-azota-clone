import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {authService} from '@/server/authService';
import {PATCH as publish} from '@/app/api/admin/exams/route';
import {POST as createUser,PUT as editUser,DELETE as removeUser} from '@/app/api/admin/users/route';
import {DELETE as removeGrade} from '@/app/api/admin/submissions/route';
import {POST as submit} from '@/app/api/submissions/route';
import {POST as start} from '@/app/api/exams/[id]/attempt/route';
import {examService} from '@/server/examService';
import {examVersion} from '@/server/examVersion';
import {submissionEditRevision} from '@/server/submissionDeletion';
import {rowEditRevision} from '@/server/examVersion';
const db=vi.hoisted(()=>({
 $transaction:vi.fn(),$queryRaw:vi.fn(),
 user:{findUnique:vi.fn(),create:vi.fn(),update:vi.fn(),deleteMany:vi.fn()},
 exam:{findUnique:vi.fn(),findMany:vi.fn(),update:vi.fn(),updateMany:vi.fn(),count:vi.fn()},
 submission:{findUnique:vi.fn(),create:vi.fn(),delete:vi.fn(),count:vi.fn()},
}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
const actor={id:'actor',role:'ADMIN',phone:'0969000000',fullName:'QA Actor',passwordHash:'fake-before',email:null,createdAt:new Date('2026-12-20'),updatedAt:new Date('2026-12-20')};
const target={...actor,id:'target',role:'USER',phone:'0969000001'};
const changed={...actor,passwordHash:'fake-after'};
const paper={id:'paper',title:'QA paper',durationMinutes:20,totalQuestions:1,createdAt:new Date('2026-12-20'),authorId:target.id,isPublic:true,settingsJson:'{"showResultAfterSubmit":"hidden"}',questionsJson:JSON.stringify([{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]),author:null,_count:{submissions:0}};
const grade={id:'grade',paperId:null,examId:paper.id,userId:target.id,studentName:'QA',studentPhone:null,score:10,totalScore:10,answersJson:'{"1":"A"}',proctoringReportJson:'{}',submittedAt:new Date('2026-12-20')};
const revision=rowEditRevision(paper),token=authService.createToken({userId:actor.id,role:actor.role,fullName:actor.fullName},actor.passwordHash);
const req=(url:string,method:string,body?:object,headers?:Record<string,string>)=>new NextRequest('http://localhost'+url,{method,headers:{authorization:'Bearer '+token,...headers},...(body?{body:JSON.stringify(body)}:{})});
const attempt=()=>submit(req('/api/submissions','POST',{examId:paper.id,attemptId:crypto.randomUUID(),expectedUserId:actor.id,answers:{1:'A'}}));
beforeEach(()=>{
 vi.resetAllMocks();db.user.findUnique.mockImplementation(async({where})=>where.id===actor.id?actor:target);
 db.$transaction.mockImplementation(async fn=>fn(db));
 db.$queryRaw.mockImplementation(async(q)=>String(q.strings).includes('FROM users')?[changed,target]:[{id:paper.id}]);
 db.exam.findUnique.mockResolvedValue(paper);db.exam.findMany.mockResolvedValue([paper]);db.exam.update.mockResolvedValue({...paper,isPublic:false});db.exam.updateMany.mockResolvedValue({count:1});db.exam.count.mockResolvedValue(0);
 db.submission.findUnique.mockImplementation(async({where})=>where.id===grade.id?grade:null);db.submission.count.mockResolvedValue(0);db.submission.create.mockImplementation(async({data})=>({...data,submittedAt:new Date(),user:{id:actor.id,fullName:actor.fullName,phone:actor.phone,email:null}}));
 db.submission.delete.mockResolvedValue(grade);db.user.create.mockResolvedValue(target);db.user.update.mockResolvedValue(target);db.user.deleteMany.mockResolvedValue({count:1});
});
describe('credential reset between authentication and durable mutation',()=>{
 it.each([
  ['exam visibility',()=>publish(req('/api/admin/exams','PATCH',{examId:paper.id,isPublic:false,editRevision:revision}))],
  ['create account',()=>createUser(req('/api/admin/users','POST',{fullName:'QA new',phone:'0969000002',password:'FakeLocal-12345'}))],
  ['edit account',()=>editUser(req('/api/admin/users','PUT',{userId:target.id,fullName:'Changed QA'}))],
  ['delete account',()=>removeUser(req('/api/admin/users?userId='+target.id,'DELETE'))],
  ['delete grade',()=>removeGrade(req('/api/admin/submissions?id='+grade.id,'DELETE',undefined,{'x-submission-edit-revision':submissionEditRevision(grade)}))],
  ['submit grade',attempt],
 ] as const)('rejects %s with a stale credential, preserving data',async(_name,run)=>{
  const response=await run();expect(response.status).toBe(401);expect((await response.json()).code).toBe('AUTH_SESSION_INVALID');
  for(const op of [db.exam.update,db.exam.updateMany,db.user.create,db.user.update,db.user.deleteMany,db.submission.create,db.submission.delete])expect(op).not.toHaveBeenCalled();
 });
 it('allows a matching current credential and does not serialize proof or credential hash',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[actor,target]:[{id:paper.id}]);
  const response=await publish(req('/api/admin/exams','PATCH',{examId:paper.id,isPublic:false,editRevision:revision}));
  expect(response.status).toBe(200);expect(await response.text()).not.toContain(actor.passwordHash);expect(db.exam.updateMany).toHaveBeenCalledTimes(1);
 });
 it('rechecks author/manager access when a role changes, and refuses a private paper',async()=>{
  db.exam.findUnique.mockResolvedValue({...paper,isPublic:false});
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{...actor,role:'USER'}]:[{id:paper.id}]);
  const response=await attempt();expect(response.status).toBe(403);expect((await response.json()).code).toBe('EXAM_ACCESS_CHANGED');expect(db.submission.create).not.toHaveBeenCalled();
 });
 it('returns a confirmed hidden-score receipt if the credential changes after a successful grade',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[actor]:[{id:paper.id}]);
  db.user.findUnique.mockResolvedValueOnce(actor).mockResolvedValue(changed);
  const response=await attempt();expect(response.status).toBe(200);const data=await response.json();expect(data.submission.score).toBeNull();expect(data.submission.answers).toEqual({});expect(db.submission.create).toHaveBeenCalledTimes(1);
 });
 it('returns a confirmed receipt if a post-commit paper read fails, rather than requesting a duplicate submission',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[actor]:[{id:paper.id}]);
  db.exam.findUnique.mockResolvedValueOnce(paper).mockResolvedValueOnce(paper).mockRejectedValue(new Error('fake unavailable after commit'));
  const response=await attempt();expect(response.status).toBe(200);const data=await response.json();expect(data.submission.score).toBeNull();expect(data.submission.id).toBeTruthy();expect(db.submission.create).toHaveBeenCalledTimes(1);
 });
 it('does not issue an attempt lease with a stale credential or stale manager role',async()=>{
  db.exam.findUnique.mockResolvedValue({...paper,isPublic:false});
  const version=examVersion((await examService.getExam(paper.id))!);
  const run=()=>start(req('/api/exams/'+paper.id+'/attempt','POST',{attemptId:crypto.randomUUID(),examVersion:version,expectedUserId:actor.id}),{params:{id:paper.id}});
  let response=await run();expect(response.status).toBe(401);expect((await response.json()).attemptToken).toBeUndefined();
  db.$queryRaw.mockResolvedValue([{...actor,role:'USER'}]);
  response=await run();expect(response.status).toBe(403);expect((await response.json()).attemptToken).toBeUndefined();
  db.$queryRaw.mockResolvedValue([actor]);
  response=await run();expect(response.status).toBe(200);expect((await response.json()).attemptToken).toBeTruthy();
  expect(db.submission.create).not.toHaveBeenCalled();
 });
 it('rejects preview before grading after credential reset or demotion',async()=>{
  const preview=()=>submit(req('/api/submissions','POST',{examId:paper.id,isPreview:true,answers:{1:'A'}}));
  let response=await preview();expect(response.status).toBe(401);
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{...actor,role:'USER'}]:[{id:paper.id}]);
  response=await preview();expect(response.status).toBe(403);expect((await response.json()).submission).toBeUndefined();
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[actor]:[{id:paper.id}]);
  response=await preview();expect(response.status).toBe(200);expect((await response.json()).submission.score).toBe(10);
  expect(db.submission.create).not.toHaveBeenCalled();
 });
 it('keeps the durable receipt but hides the grade if authority changes at the final read lock',async()=>{
  let accountLocks=0;
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[++accountLocks===1?actor:changed]:[{id:paper.id}]);
  const res=await attempt();expect(res.status).toBe(200);const body=await res.json();
  expect(body.submission.id).toBeTruthy();expect(body.submission.score).toBeNull();expect(body.submission.answers).toEqual({});
  expect(db.submission.create).toHaveBeenCalledTimes(1);expect(accountLocks).toBe(2);
 });
 it('allows an ordinary public attempt after demotion, without showing hidden score',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{...actor,role:'USER'}]:[{id:paper.id}]);
  db.user.findUnique.mockResolvedValueOnce(actor).mockResolvedValue({...actor,role:'USER'});
  const response=await attempt();expect(response.status).toBe(200);const data=await response.json();expect(data.submission.score).toBeNull();expect(data.submission.answers).toEqual({});expect(db.submission.create).toHaveBeenCalledTimes(1);
 });
});
