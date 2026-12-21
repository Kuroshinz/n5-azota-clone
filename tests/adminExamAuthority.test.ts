import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {POST,PATCH,DELETE,PUT} from '@/app/api/admin/exams/route';
import {rowEditRevision} from '@/server/examVersion';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '@/types/exam';
import {examService} from '@/server/examService';
const db=vi.hoisted(()=>({
  $transaction:vi.fn(),$queryRaw:vi.fn(),
  exam:{findMany:vi.fn(),findUnique:vi.fn(),updateMany:vi.fn(),deleteMany:vi.fn(),update:vi.fn(),create:vi.fn()},
  submission:{count:vi.fn()},user:{findUnique:vi.fn()}
}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential({userId:'actor',role:'ADMIN'},'fake'),isAdminOrOwner:(u:any)=>['ADMIN','OWNER'].includes(u?.role)}));
const questions:Exam['questions']=[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}];
const row={id:'paper',title:'QA paper',authorId:'teacher',durationMinutes:20,totalQuestions:1,createdAt:new Date('2026-12-20T00:00:00Z'),isPublic:false,questionsJson:JSON.stringify(questions),settingsJson:'{}',author:null,_count:{submissions:0}};
const revision=rowEditRevision(row);
const auth={id:'actor',phone:'0900000001',role:'USER',passwordHash:'fake'};
const req=(method:string,body?:object,suffix='')=>new NextRequest('http://localhost/api/admin/exams'+suffix,{method,headers:{'x-exam-edit-revision':revision},...(body?{body:JSON.stringify(body)}:{})});
beforeEach(()=>{
 vi.resetAllMocks();
 db.$transaction.mockImplementation(async fn=>fn(db));
 db.$queryRaw.mockImplementation(async (q)=>String(q.strings).includes('FROM users')?[auth]:[{id:row.id}]);
 db.exam.findMany.mockResolvedValue([row]);db.exam.findUnique.mockImplementation(async ({where})=>where.id===row.id?row:null);
 db.exam.updateMany.mockResolvedValue({count:1});db.exam.deleteMany.mockResolvedValue({count:1});
 db.exam.update.mockImplementation(async ({data})=>({...row,...data}));db.exam.create.mockImplementation(async ({data})=>({...row,...data}));
 db.submission.count.mockResolvedValue(0);
});
describe('current authority required at the exam mutation boundary',()=>{
 it.each([
  ['single delete',()=>DELETE(req('DELETE',undefined,'?examId=paper'))],
  ['bulk delete',()=>POST(req('POST',{action:'bulk_delete',examIds:['paper'],editRevisions:[{id:'paper',revision}]}))],
  ['visibility',()=>PATCH(req('PATCH',{examId:'paper',isPublic:true,editRevision:revision}))],
  ['bulk visibility',()=>POST(req('POST',{action:'bulk_visibility',examIds:['paper'],isPublic:true,editRevisions:[{id:'paper',revision}]}))],
  ['metadata',()=>PUT(req('PUT',{examId:'paper',title:'Changed',editRevision:revision}))],
  ['clone',()=>POST(req('POST',{action:'clone',examId:'paper'}))]
 ] as const)('refuses %s when initially authorized actor was demoted',async (_name,operation)=>{
  const result=await operation();expect(result.status).toBe(403);
  expect((await result.json()).code).toBe('EXAM_MUTATION_FORBIDDEN');
  expect(db.exam.updateMany).not.toHaveBeenCalled();expect(db.exam.deleteMany).not.toHaveBeenCalled();
  expect(db.exam.create).not.toHaveBeenCalled();expect(db.exam.update).not.toHaveBeenCalled();
 });
 it('takes the exam lock before checking current actor authority',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{...auth,role:'ADMIN'}]:[{id:'paper'}]);
  expect((await PATCH(req('PATCH',{examId:'paper',isPublic:true,editRevision:revision}))).status).toBe(200);
  expect(db.$queryRaw.mock.calls[0][0].sql).toContain('FROM exams');
  expect(db.$queryRaw.mock.calls[1][0].sql).toContain('FOR SHARE');
 });
 it('allows an ordinary author but not a non-author when using the shared mutation service',async()=>{
  const draft={...row,createdAt:row.createdAt.toISOString(),questions,settings:DEFAULT_EXAM_SETTINGS,editRevision:revision};
  await expect(examService.saveExam({...draft,title:'No'},{durable:true,expected:draft,authority:{actorId:'actor'}})).rejects.toMatchObject({code:'EXAM_MUTATION_FORBIDDEN'});
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{...auth,id:'teacher'}]:[{id:'paper'}]);
  await expect(examService.saveExam({...draft,title:'Yes'},{durable:true,expected:draft,authority:{actorId:'teacher'}})).resolves.toMatchObject({title:'Yes'});
 });
});
