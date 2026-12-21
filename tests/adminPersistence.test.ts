import {rememberCredential} from '@/server/sessionAuthority';
import { beforeEach, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as exams from '../src/app/api/admin/exams/route';
import * as submissions from '../src/app/api/admin/submissions/route';

const db = vi.hoisted(() => ({
  enabled: true, allowed: true,
  $transaction: vi.fn(), $queryRaw: vi.fn(),
  exam: { findMany: vi.fn(), delete: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  submission: { findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), count: vi.fn() }
}));
vi.mock('@/server/prisma', () => ({ get isDatabaseConfigured(){return db.enabled;}, prisma: db }));
vi.mock('@/server/authService', () => ({ getAuthUser: () => rememberCredential({userId:'owner',role:'OWNER'},'fake'), isAdminOrOwner: () => db.allowed }));
const request = (params = '', body?: object) => new NextRequest('http://localhost/api/admin/test' + params,
  body ? {method:'POST',body:JSON.stringify(body)} : {});
beforeEach(() => {
  db.enabled = db.allowed = true;
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async fn => fn(db));
});
it('checks access before reporting database state', async () => {
  db.allowed = db.enabled = false;
  for (const route of [exams,submissions]) expect((await route.GET(request())).status).toBe(403);
});
it('returns unavailable for missing configuration instead of a demo list', async () => {
  db.enabled = false;
  for (const route of [exams,submissions]) expect((await route.GET(request())).status).toBe(503);
});
it('never reports a successful read or write after a database error', async () => {
  for (const model of [db.exam,db.submission])
    for (const op of Object.values(model)) op.mockRejectedValue(new Error('internal-db-detail'));
  db.$queryRaw.mockRejectedValue(new Error('internal-db-detail'));
  const replies = await Promise.all([exams.GET(request()),submissions.GET(request()),
    submissions.GET(request('?id=demo')),exams.PATCH(request('',{examId:'1',isPublic:false})),
    exams.DELETE(request('?examId=1')),submissions.DELETE(new NextRequest('http://localhost/api/admin/submissions?id=1',{method:'DELETE',headers:{'x-submission-edit-revision':'a'.repeat(64)}})),
    exams.POST(request('',{action:'bulk_delete',examIds:['1']}))]);
  for(const response of replies){
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('internal-db-detail');
  }
});
it('limits bulk edits to visibility and reports actual affected rows', async () => {
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'1'},{id:'2'}]);
  db.exam.findMany.mockResolvedValue([{id:'1'},{id:'2'}]);
  db.exam.updateMany.mockResolvedValue({count:1});
  const res = await exams.POST(request('',{action:'bulk_visibility',examIds:['1','2','2'],isPublic:false}));
  expect(db.exam.updateMany).toHaveBeenCalledWith({where:{id:{in:['1','2']}},data:{isPublic:false}});
  expect((await res.json()).count).toBe(1);
});

it('locks selected exams, then rejects single or bulk deletes if any submission exists', async () => {
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'1'},{id:'2'}]);
  db.submission.count.mockResolvedValue(1);
  const replies = await Promise.all([
    exams.DELETE(request('?examId=1')),
    exams.POST(request('',{action:'bulk_delete',examIds:['2','1','2']})),
  ]);
  for (const reply of replies) expect(reply.status).toBe(409);
  expect(db.$queryRaw.mock.calls[0][0].sql).toContain('FOR UPDATE');
  expect(db.submission.count).toHaveBeenCalledWith({where:{examId:{in:['1','2']}}});
  expect(db.exam.deleteMany).not.toHaveBeenCalled();
});
it('deletes only locked empty exams and returns actual affected rows', async () => {
  db.$queryRaw.mockImplementation(async q=>String(q.strings).includes('FROM users')?[{id:'owner',role:'OWNER',passwordHash:'fake'}]:[{id:'1'}]);
  db.submission.count.mockResolvedValue(0);
  db.exam.deleteMany.mockResolvedValue({count:1});
  const result = await exams.POST(request('',{action:'bulk_delete',examIds:['1','missing']}));
  expect(result.status).toBe(200);
  expect((await result.json()).count).toBe(1);
  expect(db.exam.deleteMany).toHaveBeenCalledWith({where:{id:{in:['1']}}});
});
