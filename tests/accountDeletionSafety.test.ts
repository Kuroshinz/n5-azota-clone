import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE, POST } from '@/app/api/admin/users/route';
import { authService } from '@/server/authService';

const db=vi.hoisted(()=>({
  user:{findUnique:vi.fn(),delete:vi.fn(),deleteMany:vi.fn()},
  exam:{count:vi.fn()},submission:{count:vi.fn()},
  $queryRaw:vi.fn(),$transaction:vi.fn(),
}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:db}));
const owner={id:'qa-owner',role:'OWNER',phone:'0955500000',fullName:'QA Owner'};
const target={id:'qa-user',role:'USER',phone:'0955500001',fullName:'QA User'};
const other={...target,id:'qa-other',phone:'0955500002'};
const token=authService.createToken({userId:owner.id,role:owner.role,fullName:owner.fullName});
const req=(ids:string[],bulk=false)=>new NextRequest('http://localhost/api/admin/users'+(bulk?'':'?userId='+ids[0]),{
  method:bulk?'POST':'DELETE',headers:{authorization:'Bearer '+token},...(bulk?{body:JSON.stringify({action:'bulk_delete',userIds:ids})}:{})
});
beforeEach(()=>{
  vi.resetAllMocks();
  db.user.findUnique.mockImplementation(async ({where})=>[owner,target,other].find(x=>x.id===where.id)??null);
  db.$transaction.mockImplementation(async fn=>fn(db));
  db.$queryRaw.mockResolvedValue([owner,target,other]);
  db.exam.count.mockResolvedValue(0);db.submission.count.mockResolvedValue(0);
  db.user.delete.mockResolvedValue(target);db.user.deleteMany.mockResolvedValue({count:2});
});
it('does not orphan an account submission (or turn a private result into an unlisted guest result)',async()=>{
  db.$queryRaw.mockResolvedValue([owner,target]);db.submission.count.mockResolvedValue(1);
  const r=await DELETE(req([target.id]));
  expect(r.status).toBe(409);expect((await r.json()).code).toBe('USER_HAS_RECORDS');
  expect(db.user.delete).not.toHaveBeenCalled();expect(db.user.deleteMany).not.toHaveBeenCalled();
});
it('does not orphan an authored exam and does not partially delete a mixed selection',async()=>{
  db.exam.count.mockResolvedValue(1);
  const r=await POST(req([target.id,other.id],true));
  expect(r.status).toBe(409);
  expect(db.user.delete).not.toHaveBeenCalled();expect(db.user.deleteMany).not.toHaveBeenCalled();
});
it('locks accounts before counting and deletes only when all selected accounts are empty',async()=>{
  const r=await POST(req([target.id,other.id,target.id],true));
  expect(r.status).toBe(200);expect((await r.json()).count).toBe(2);
  expect(db.$queryRaw.mock.calls[0][0].sql).toContain('FOR UPDATE');
  expect(db.user.deleteMany).toHaveBeenCalledWith({where:{id:{in:[other.id,target.id]}}});
});
it('rejects protected users in a selection rather than deleting only some',async()=>{
  db.$queryRaw.mockResolvedValue([owner,target]);
  const r=await POST(req([owner.id,target.id],true));
  expect(r.status).toBe(403);
  expect(db.user.delete).not.toHaveBeenCalled();expect(db.user.deleteMany).not.toHaveBeenCalled();
});
it('reports database failure without a successful or partial delete',async()=>{
  db.$transaction.mockRejectedValue(new Error('private database details'));
  const r=await POST(req([target.id,other.id],true));
  expect(r.status).toBe(503);expect(await r.text()).not.toContain('private database details');
});

it('rechecks actor and target roles inside the deletion transaction',async()=>{
  db.$queryRaw.mockResolvedValue([{...owner,role:'USER'},target,other]);
  expect((await POST(req([target.id,other.id],true))).status).toBe(403);
  expect(db.user.deleteMany).not.toHaveBeenCalled();
});
it('rejects missing or malformed selections without partial writes',async()=>{
  db.$queryRaw.mockResolvedValue([owner,target]);
  expect((await POST(req([target.id,other.id],true))).status).toBe(404);
  expect((await POST(req([''],true))).status).toBe(400);
  expect(db.user.deleteMany).not.toHaveBeenCalled();
});
