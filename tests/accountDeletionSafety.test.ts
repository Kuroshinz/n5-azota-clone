import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { accountEditRevision } from '@/server/accountRevision';
import { DELETE, POST, GET } from '@/app/api/admin/users/route';
import { authService } from '@/server/authService';

const db=vi.hoisted(()=>({
  user:{findMany:vi.fn(),findUnique:vi.fn(),delete:vi.fn(),deleteMany:vi.fn()},
  exam:{count:vi.fn()},submission:{count:vi.fn()},
  $queryRaw:vi.fn(),$transaction:vi.fn(),
}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:db}));
const owner={id:'qa-owner',role:'OWNER',phone:'0955500000',fullName:'QA Owner',passwordHash:'fake'};
const target={createdAt:new Date('2026-01-01'),updatedAt:new Date('2026-01-01'),email:null,id:'qa-user',role:'USER',phone:'0955500001',fullName:'QA User'};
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

it('rejects a stale confirmed account deletion and an entire changed bulk selection',async()=>{
  const revision='a'.repeat(64);
  const single=new NextRequest('http://localhost/api/admin/users?userId='+target.id,{method:'DELETE',headers:{authorization:'Bearer '+token,'x-account-edit-revision':revision}});
  expect((await DELETE(single)).status).toBe(409);
  const bulk=new NextRequest('http://localhost/api/admin/users',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({action:'bulk_delete',userIds:[target.id,other.id],editRevisions:[{id:target.id,revision},{id:other.id,revision}]})});
  expect((await POST(bulk)).status).toBe(409);
  expect(db.user.deleteMany).not.toHaveBeenCalled();
});

it('returns opaque revision without password hashes or update timestamps; fresh confirmation succeeds',async()=>{
  db.user.findMany.mockResolvedValue([target]);
  const r=await GET(new NextRequest('http://localhost/api/admin/users',{headers:{authorization:'Bearer '+token}}));
  expect(r.status).toBe(200);
  const {users}=await r.json();
  expect(users[0].editRevision).toBe(accountEditRevision(target));
  expect(users[0]).not.toHaveProperty('passwordHash');
  expect(users[0]).not.toHaveProperty('updatedAt');
  const single=new NextRequest('http://localhost/api/admin/users?userId='+target.id,{method:'DELETE',headers:{authorization:'Bearer '+token,'x-account-edit-revision':users[0].editRevision}});
  expect((await DELETE(single)).status).toBe(200);
});
it('rejects malformed bulk revisions and missing confirmed accounts',async()=>{
  const request=(editRevisions:unknown)=>new NextRequest('http://localhost/api/admin/users',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({action:'bulk_delete',userIds:[target.id,other.id],editRevisions})});
  expect((await POST(request([{id:target.id,revision:accountEditRevision(target)}]))).status).toBe(400);
  db.$queryRaw.mockResolvedValue([owner,target]);
  expect((await POST(request([{id:target.id,revision:accountEditRevision(target)},{id:other.id,revision:accountEditRevision(other)}]))).status).toBe(409);
  expect(db.user.deleteMany).not.toHaveBeenCalled();
});
