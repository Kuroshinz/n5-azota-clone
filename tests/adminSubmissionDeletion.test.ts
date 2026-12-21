import {rememberCredential} from '@/server/sessionAuthority';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {DELETE,GET} from '@/app/api/admin/submissions/route';
const fake=vi.hoisted(()=>({
  auth:{userId:'admin',role:'ADMIN'},actor:{id:'admin',role:'ADMIN',passwordHash:'fake'},
  $transaction:vi.fn(),$queryRaw:vi.fn(),submission:{findUnique:vi.fn(),findMany:vi.fn(),delete:vi.fn()}
}));
vi.mock('@/server/prisma',()=>({isDatabaseConfigured:true,prisma:fake}));
vi.mock('@/server/authService',()=>({getAuthUser:()=>rememberCredential(fake.auth,'fake'),isAdminOrOwner:(u:any)=>['OWNER','ADMIN'].includes(u?.role)}));
const original={id:'s',examId:'e',userId:'u',studentName:'QA',studentPhone:null,score:6,totalScore:10,answersJson:'{bad json',proctoringReportJson:'{}',submittedAt:new Date('2026-12-20T00:00:00Z'),exam:{title:'Paper'}};
const request=(revision?:string)=>new NextRequest('http://localhost/api/admin/submissions?id=s',{method:'DELETE',headers:revision===undefined?{}:{'x-submission-edit-revision':revision}});
const listing=()=>GET(new NextRequest('http://localhost/api/admin/submissions'));
async function getRevision(){const reply=await listing();expect(reply.status).toBe(200);const {submissions:[row]}=await reply.json();expect(row.editRevision).toMatch(/^[a-f0-9]{64}$/);expect(row).not.toHaveProperty('answersJson');return row.editRevision as string;}
beforeEach(()=>{
  vi.resetAllMocks();
  fake.$transaction.mockImplementation(async fn=>fn(fake));
  fake.$queryRaw.mockImplementation(async (sql)=>String(sql.strings).includes('FROM users')?[fake.actor]:[{id:'s'}]);
  fake.actor={id:'admin',role:'ADMIN',passwordHash:'fake'};
  fake.submission.findMany.mockResolvedValue([original]);
  fake.submission.findUnique.mockResolvedValue(original);
  fake.submission.delete.mockResolvedValue(original);
});
describe('admin submission deletion confirmation',()=>{
  it('requires a current revision and rejects malformed revision before mutation',async()=>{
    expect((await DELETE(request())).status).toBe(409);
    expect((await DELETE(request('invalid'))).status).toBe(400);
    expect(fake.$transaction).not.toHaveBeenCalled();
    expect(fake.submission.delete).not.toHaveBeenCalled();
  });
  for(const [field,value] of Object.entries({score:9,totalScore:20,answersJson:'{}',proctoringReportJson:'{"outScreenCount":1}',studentName:'Changed',userId:null,examId:'other'})){
    it('rejects a stale '+field+' revision without removing data',async()=>{
      const revision=await getRevision();
      fake.submission.findUnique.mockResolvedValue({...original,[field]:value});
      const r=await DELETE(request(revision));
      expect(r.status).toBe(409);
      expect((await r.json()).code).toBe('SUBMISSION_EDIT_CONFLICT');
      expect(fake.submission.delete).not.toHaveBeenCalled();
    });
  }
  it('rechecks the current actor and locks before deleting only the selected row',async()=>{
    const revision=await getRevision();
    fake.actor={id:'admin',role:'USER',passwordHash:'fake'};
    expect((await DELETE(request(revision))).status).toBe(403);
    expect(fake.submission.delete).not.toHaveBeenCalled();
    fake.actor={id:'admin',role:'ADMIN',passwordHash:'fake'};
    expect((await DELETE(request(revision))).status).toBe(200);
    expect(fake.submission.delete).toHaveBeenCalledTimes(1);
    expect(fake.submission.delete).toHaveBeenCalledWith({where:{id:'s'}});
    expect(fake.$queryRaw.mock.calls.some(([q])=>String(q.strings).includes('FROM submissions')&&String(q.strings).includes('FOR UPDATE'))).toBe(true);
  });
  it('returns conflict if the confirmed row disappeared',async()=>{
    const revision=await getRevision();
    fake.submission.findUnique.mockResolvedValue(null);
    expect((await DELETE(request(revision))).status).toBe(409);
    expect(fake.submission.delete).not.toHaveBeenCalled();
  });
});
