import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {PUT} from '@/app/api/admin/exams/route';
const mocks=vi.hoisted(()=>({getExam:vi.fn(),saveExam:vi.fn(),findUser:vi.fn(),allowed:true}));
vi.mock('@/server/examService',()=>({examService:{getExam:mocks.getExam,saveExam:mocks.saveExam}}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:{user:{findUnique:mocks.findUser}}}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential({userId:'owner',role:'OWNER'},'fake'),isAdminOrOwner:()=>mocks.allowed}));
const revision='a'.repeat(64);
const original={id:'paper',title:'QA',durationMinutes:20,authorId:'teacher',isPublic:false,questions:[{id:1}],editRevision:revision,settings:{showResultAfterSubmit:'hidden',startTime:'2026-12-20T01:00:00Z',endTime:'2026-12-20T10:00:00Z',password:'••••••••'}};
const put=(data:unknown)=>PUT(new NextRequest('http://localhost/api/admin/exams',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));
beforeEach(()=>{vi.clearAllMocks();mocks.allowed=true;mocks.getExam.mockResolvedValue(original);mocks.saveExam.mockResolvedValue(original);mocks.findUser.mockResolvedValue({id:'other'});});
describe('admin quick edit integrity',()=>{
 it.each([null,[],{}, {examId:1}, {examId:'paper',title:'   '},{examId:'paper',title:3},{examId:'paper',durationMinutes:0},{examId:'paper',durationMinutes:301},{examId:'paper',durationMinutes:'20'},{examId:'paper',durationMinutes:1.5},{examId:'paper',isPublic:'false'},{examId:'paper',authorId:null},{examId:'paper',authorId:123},{examId:'paper',settings:[]},{examId:'paper',settings:{pinDigest:'internal'}},{examId:'paper',settings:{startTime:'2026-02-30T00:00:00Z'}},{examId:'paper',settings:{startTime:'2026-12-20T11:00:00Z'}},{examId:'paper',settings:{maxViolations:-1}}])('rejects malformed metadata before persistence: %j',async data=>{
   expect((await put(data)).status).toBe(400);expect(mocks.saveExam).not.toHaveBeenCalled();
 });
 it('requires an existing reassignment target instead of returning misleading success',async()=>{
   mocks.findUser.mockResolvedValue(null);
   expect((await put({examId:'paper',authorId:'missing'})).status).toBe(400);
   expect(mocks.saveExam).not.toHaveBeenCalled();
 });
 it('preserves hidden settings, schedule, PIN and question revision on a valid edit',async()=>{
   expect((await put({examId:'paper',editRevision:revision,title:' Revised ',durationMinutes:30,settings:{shuffleOptions:true},authorId:'other'})).status).toBe(200);
   expect(mocks.saveExam).toHaveBeenCalledWith(expect.objectContaining({title:'Revised',durationMinutes:30,authorId:'other',isPublic:false,questions:original.questions,settings:expect.objectContaining({...original.settings,shuffleOptions:true})}),{durable:true,expected:original,authority:{actorId:'owner',adminOnly:true,session:expect.objectContaining({userId:'owner'})}});
 });
 it('rejects a stale revision without writing',async()=>{
   expect((await put({examId:'paper',editRevision:'b'.repeat(64),title:'stale'})).status).toBe(409);expect(mocks.saveExam).not.toHaveBeenCalled();
 });
 it('does not validate or write data for unauthorized callers',async()=>{
   mocks.allowed=false;expect((await put({examId:'paper',durationMinutes:0})).status).toBe(403);expect(mocks.getExam).not.toHaveBeenCalled();expect(mocks.saveExam).not.toHaveBeenCalled();
 });
});
