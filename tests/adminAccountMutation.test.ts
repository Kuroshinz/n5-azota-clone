import {beforeEach,it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {PATCH,POST,PUT} from '@/app/api/admin/users/route';
import {authService} from '@/server/authService';
import {accountEditRevision} from '@/server/accountRevision';
const db=vi.hoisted(()=>({user:{findUnique:vi.fn(),update:vi.fn(),updateMany:vi.fn(),create:vi.fn()},$transaction:vi.fn(),$queryRaw:vi.fn()}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:db}));
const base={createdAt:new Date('2026-01-01'),updatedAt:new Date('2026-01-01'),email:null,passwordHash:'fake'};
const actor={...base,id:'qa-actor',role:'OWNER',phone:'0999111100',fullName:'QA Owner'};
const target={...base,id:'qa-target',role:'USER',phone:'0999111101',fullName:'QA Target'};
const second={...target,id:'qa-second',phone:'0999111102'};
const token=authService.createToken({userId:actor.id,role:'OWNER',fullName:actor.fullName});
const req=(method:string,body:object)=>new NextRequest('http://localhost/api/admin/users',{method,headers:{authorization:'Bearer '+token},body:JSON.stringify(body)});
beforeEach(()=>{
 vi.resetAllMocks();
 db.user.findUnique.mockImplementation(async ({where})=>[actor,target,second].find(r=>r.id===where.id)??null);
 db.user.update.mockResolvedValue(target);
 db.user.updateMany.mockResolvedValue({count:2});
 db.$transaction.mockImplementation(async fn=>fn(db));
 db.$queryRaw.mockResolvedValue([actor,target,second]);
});
it('rejects stale single role or profile changes without updating the account',async()=>{
 const editRevision=accountEditRevision({...target,fullName:'Old name'});
 expect((await PATCH(req('PATCH',{userId:target.id,newRole:'ADMIN',editRevision}))).status).toBe(409);
 expect((await PUT(req('PUT',{userId:target.id,fullName:'Edited Name',editRevision}))).status).toBe(409);
 expect(db.user.update).not.toHaveBeenCalled();
});
it('refuses an entire bulk selection when any account is missing or changed',async()=>{
 db.$queryRaw.mockResolvedValue([actor,target]);
 const response=await POST(req('POST',{action:'bulk_role',userIds:[target.id,second.id],newRole:'ADMIN',editRevisions:[target,second].map(u=>({id:u.id,revision:accountEditRevision(u)}))}));
 expect(response.status).toBe(409);
 expect(db.user.update).not.toHaveBeenCalled();
 expect(db.user.updateMany).not.toHaveBeenCalled();
});
it('rechecks actor and target privileges after locking even for legacy clients',async()=>{
 db.$queryRaw.mockResolvedValue([{...actor,role:'USER'},target]);
 expect((await PATCH(req('PATCH',{userId:target.id,newRole:'ADMIN'}))).status).toBe(403);
 db.$queryRaw.mockResolvedValue([actor,{...target,role:'OWNER'}]);
 expect((await POST(req('POST',{action:'owner_reset_password',targetUserId:target.id,newPassword:'FakeQA-12345'}))).status).toBe(403);
 expect(db.user.update).not.toHaveBeenCalled();
});
it('validates all metadata before changing a password',async()=>{
 expect((await PUT(req('PUT',{userId:target.id,fullName:' ',newPassword:'FakeQA-12345'}))).status).toBe(400);
 expect(db.user.update).not.toHaveBeenCalled();
});
it('updates valid combined credentials and metadata atomically and only returns safe fields',async()=>{
 db.user.update.mockImplementation(async ({data})=>({...target,...data}));
 const response=await PUT(req('PUT',{userId:target.id,fullName:'Updated Name',newPassword:'FakeQA-12345',editRevision:accountEditRevision(target)}));
 expect(response.status).toBe(200);
 expect(db.user.update).toHaveBeenCalledTimes(1);
 const body=await response.json();
 expect(body.user.fullName).toBe('Updated Name');
 expect(body.user).not.toHaveProperty('passwordHash');
});

const newAccount={fullName:'QA New Account',phone:'0999111199',email:'QA@example.test',password:'FakeQA-12345',role:'ADMIN'};
it('refuses creating an administrator after the actor loses owner authority',async()=>{
 db.$queryRaw.mockResolvedValue([{...actor,role:'ADMIN'}]);
 expect((await POST(req('POST',newAccount))).status).toBe(403);
 expect(db.user.create).not.toHaveBeenCalled();
});
it('refuses creating an ordinary account after the actor loses all management authority',async()=>{
 db.$queryRaw.mockResolvedValue([{...actor,role:'USER'}]);
 expect((await POST(req('POST',{...newAccount,role:'USER'}))).status).toBe(403);
 expect(db.user.create).not.toHaveBeenCalled();
});
it('validates creation metadata and returns explicit duplicate or unavailable responses',async()=>{
 expect((await POST(req('POST',{...newAccount,email:'not an email'}))).status).toBe(400);
 expect(db.user.create).not.toHaveBeenCalled();
 db.user.create.mockRejectedValueOnce({code:'P2002'});
 expect((await POST(req('POST',newAccount))).status).toBe(409);
 db.user.create.mockRejectedValueOnce(new Error('private DB detail'));
 const response=await POST(req('POST',newAccount));
 expect(response.status).toBe(503);
 expect(await response.text()).not.toContain('private DB detail');
});
it('creates only under an authorized locked actor and returns safe normalized metadata',async()=>{
 db.user.create.mockImplementation(async ({data})=>({...base,...data,id:'new-account'}));
 db.$queryRaw.mockResolvedValue([actor]);
 const response=await POST(req('POST',newAccount));
 expect(response.status).toBe(200);
 const {user}=await response.json();
 expect(user).toMatchObject({id:'new-account',email:'qa@example.test',role:'ADMIN'});
 expect(user).not.toHaveProperty('passwordHash');
 expect(db.$queryRaw.mock.calls.some(([q])=>String(q.strings).includes('FOR UPDATE'))).toBe(true);
 expect(db.user.create).toHaveBeenCalledTimes(1);
});
