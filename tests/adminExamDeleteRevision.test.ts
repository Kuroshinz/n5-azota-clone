import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {rowEditRevision} from '@/server/examVersion';
import {GET,POST,DELETE} from '@/app/api/admin/exams/route';
const db=vi.hoisted(()=>({
  $transaction:vi.fn(),$queryRaw:vi.fn(),
  exam:{findMany:vi.fn(),findUnique:vi.fn(),deleteMany:vi.fn(),updateMany:vi.fn()},
  submission:{count:vi.fn()},
}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential({userId:'owner',role:'OWNER'},'fake'),isAdminOrOwner:()=>true}));
const fixture=(id:string)=>({id,title:'QA '+id,durationMinutes:20,totalQuestions:1,authorId:'teacher',isPublic:false,createdAt:new Date('2026-12-20T00:00:00Z'),questionsJson:'[{"id":1,"correctAnswer":"SECRET_KEY"}]',settingsJson:'{"pinDigest":"SECRET_PIN_DIGEST"}',author:{id:'teacher',fullName:'QA'},_count:{submissions:0}});
const first=fixture('one'),second=fixture('two');
const revision=(r:typeof first)=>({id:r.id,revision:rowEditRevision(r)});
const request=(data:unknown)=>new NextRequest('http://localhost/api/admin/exams',{method:'POST',body:JSON.stringify(data)});
const remove=(rev:string)=>DELETE(new NextRequest('http://localhost/api/admin/exams?examId=one',{method:'DELETE',headers:{'x-exam-edit-revision':rev}}));
const bulk=(revisions:unknown)=>POST(request({action:'bulk_delete',examIds:['one','two'],editRevisions:revisions}));
beforeEach(()=>{
 vi.resetAllMocks();db.$transaction.mockImplementation(async fn=>fn(db));
 db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'},{id:'two'}]);
 db.exam.findMany.mockResolvedValue([first,second]);db.exam.findUnique.mockResolvedValue(first);
 db.exam.deleteMany.mockResolvedValue({count:2});db.submission.count.mockResolvedValue(0);
});
describe('admin confirmed revision deletion',()=>{
 it('lists opaque edit revisions without questions or PIN digest',async()=>{
  const res=await GET(new NextRequest('http://localhost/api/admin/exams'));
  expect(res.status).toBe(200);const data=await res.json();
  expect(data.exams[0].editRevision).toBe(rowEditRevision(first));expect(data.exams[0].questionsJson).toBeUndefined();
  expect(JSON.stringify(data)).not.toContain('SECRET_KEY');expect(JSON.stringify(data)).not.toContain('SECRET_PIN_DIGEST');
  expect(res.headers.get('cache-control')).toContain('no-store');
 });
 it('does not hide other papers when a historic paper is malformed',async()=>{
  db.exam.findMany.mockResolvedValue([first,{...second,questionsJson:'broken'}]);
  const data=await (await GET(new NextRequest('http://localhost/api/admin/exams'))).json();
  expect(data.exams[0].editRevision).toBe(rowEditRevision(first));expect(data.exams[1].editRevision).toBeNull();
  expect(data.exams[1].questionsJson).toBeUndefined();
 });
 it('returns the actual revision after upgrading a legacy PIN',async()=>{
  const legacy={...first,settingsJson:'{"password":"local-pin"}'};
  db.exam.findMany.mockResolvedValue([legacy]);db.exam.updateMany.mockResolvedValue({count:1});
  const res=await GET(new NextRequest('http://localhost/api/admin/exams'));
  expect(res.status).toBe(200);
  const data=await res.json(),upgraded=db.exam.updateMany.mock.calls[0][0].data.settingsJson;
  expect(data.exams[0].editRevision).toBe(rowEditRevision({...legacy,settingsJson:upgraded}));
  expect(JSON.stringify(data)).not.toContain('local-pin');expect(JSON.stringify(data)).not.toContain(JSON.parse(upgraded).pinDigest);
 });
 it('rejects stale single delete after locking the selected row',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'}]);db.exam.findMany.mockResolvedValue([{...first,title:'Changed'}]);
  db.exam.findUnique.mockResolvedValue({...first,title:'Changed'});
  const res=await remove(rowEditRevision(first));expect(res.status).toBe(409);expect((await res.json()).code).toBe('EXAM_EDIT_CONFLICT');expect(db.exam.deleteMany).not.toHaveBeenCalled();
 });
 it('rejects invalid revision before attempting deletion',async()=>{
  expect((await remove('invalid')).status).toBe(400);expect(db.$transaction).not.toHaveBeenCalled();
 });
 it('rejects a stale sibling atomically without deleting the unchanged paper',async()=>{
  db.exam.findMany.mockResolvedValue([first,{...second,authorId:'different'}]);
  const res=await bulk([revision(first),revision(second)]);expect(res.status).toBe(409);expect((await res.json()).code).toBe('EXAM_EDIT_CONFLICT');expect(db.exam.deleteMany).not.toHaveBeenCalled();
 });
 it('rejects missing selected row rather than deleting a subset',async()=>{
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'one'}]);db.exam.findMany.mockResolvedValue([first]);
  expect((await bulk([revision(first),revision(second)])).status).toBe(409);expect(db.exam.deleteMany).not.toHaveBeenCalled();
 });
 it('rejects partial, duplicate, extra, and malformed confirmation lists',async()=>{
  for(const invalid of [[revision(first)], [revision(first),revision(first)], [revision(first),revision(second),revision(fixture('extra'))], null, [{id:'one',revision:'bad'},revision(second)]]){
    expect((await bulk(invalid)).status).toBe(400);
  }
  expect(db.$transaction).not.toHaveBeenCalled();
 });
 it('deletes current empty revisions together, but keeps submitted grades protected',async()=>{
  const revisions=[revision(first),revision(second)];
  db.submission.count.mockResolvedValueOnce(1);
  expect((await bulk(revisions)).status).toBe(409);expect(db.exam.deleteMany).not.toHaveBeenCalled();
  expect((await bulk(revisions)).status).toBe(200);expect(db.exam.deleteMany).toHaveBeenCalledWith({where:{id:{in:['one','two']}}});
 });
});
