import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {GET} from '@/app/api/admin/exams/route';
const db=vi.hoisted(()=>({$transaction:vi.fn(),exam:{findUnique:vi.fn(),updateMany:vi.fn()},submission:{findMany:vi.fn()}}));
const tx=vi.hoisted(()=>({$queryRaw:vi.fn(),exam:{findUnique:vi.fn()},submission:{findMany:vi.fn()}}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential({userId:'owner',role:'OWNER'},'fake'),isAdminOrOwner:()=>true}));
const q={id:1,content:'QA',rawText:'QA',score:1,options:[{key:'A',content:'A'}],correctAnswer:'A'};
const row={id:'paper',title:'QA paper',authorId:'teacher',durationMinutes:20,totalQuestions:1,createdAt:new Date('2026-12-20'),isPublic:false,questionsJson:JSON.stringify([q]),settingsJson:'{"password":"local-only"}',author:null};
const req=()=>new NextRequest('http://localhost/api/admin/exams?id=paper&analytics=true');
beforeEach(()=>{
 vi.resetAllMocks();db.$transaction.mockImplementation(async fn=>fn(tx));
 tx.$queryRaw.mockResolvedValue([{id:'owner',role:'OWNER',passwordHash:'fake'}]);
 tx.exam.findUnique.mockResolvedValue(row);
 tx.submission.findMany.mockResolvedValue([{score:1,totalScore:1,answersJson:'{"1":"A"}'}]);
 db.exam.findUnique.mockResolvedValue(row);db.submission.findMany.mockResolvedValue([]);
 db.exam.updateMany.mockResolvedValue({count:1});
});
describe('analytics snapshot',()=>{
 it('reads paper and grades from a single repeatable-read snapshot; masks legacy PIN without writing',async()=>{
  const res=await GET(req());expect(res.status).toBe(200);
  expect(db.$transaction.mock.calls[0]?.[1]).toMatchObject({isolationLevel:'RepeatableRead'});
  expect(tx.exam.findUnique).toHaveBeenCalled();expect(tx.submission.findMany).toHaveBeenCalled();
  expect(db.exam.findUnique).not.toHaveBeenCalled();expect(db.submission.findMany).not.toHaveBeenCalled();
  expect(db.exam.updateMany).not.toHaveBeenCalled();
  const data=await res.json();expect(data.exam.settings.password).toBe('••••••••');
  expect(data.exam.submissionCount).toBe(1);expect(data.analytics.questionStats[0].accuracy).toBe(100);
 });
 it('returns 404 only for confirmed missing paper in snapshot',async()=>{
  tx.exam.findUnique.mockResolvedValue(null);
  expect((await GET(req())).status).toBe(404);expect(tx.submission.findMany).not.toHaveBeenCalled();
 });
 it('fails closed when snapshot query cannot complete',async()=>{
  tx.submission.findMany.mockRejectedValue(new Error('fake offline'));
  expect((await GET(req())).status).toBe(503);
 });
});
