import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {rememberCredential} from '@/server/sessionAuthority';
import {GET as users} from '@/app/api/admin/users/route';
import {GET as grades} from '@/app/api/admin/submissions/route';
import {GET as stats} from '@/app/api/admin/stats/route';
import {GET as system} from '@/app/api/admin/system/route';
import {GET as analytics} from '@/app/api/admin/exams/route';
const db=vi.hoisted(()=>({$transaction:vi.fn(),$queryRaw:vi.fn(),
 user:{findMany:vi.fn(),count:vi.fn()},exam:{findMany:vi.fn(),findUnique:vi.fn(),count:vi.fn()},
 submission:{findMany:vi.fn(),findUnique:vi.fn(),count:vi.fn()}}));
vi.mock('@/server/prisma',()=>({prisma:db,isDatabaseConfigured:true}));
vi.mock('@/server/authService',async importOriginal=>{
 const real=await importOriginal<typeof import('@/server/authService')>();
 return {...real,getAuthUser:()=>rememberCredential({userId:'qa-admin',role:'ADMIN',phone:'qa-phone'},'old-fake')};
});
const routes=[
 ['users',users,'/api/admin/users'],['grades',grades,'/api/admin/submissions'],['grade detail',grades,'/api/admin/submissions?id=qa-grade'],
 ['stats',stats,'/api/admin/stats'],['system',system,'/api/admin/system'],['analytics',analytics,'/api/admin/exams?id=qa-exam&analytics=true'],
 ['exam list',analytics,'/api/admin/exams'],['exam detail',analytics,'/api/admin/exams?id=qa-exam'],
] as const;
beforeEach(()=>{
 vi.resetAllMocks();db.$transaction.mockImplementation(async fn=>fn(db));
 for(const model of [db.user,db.exam,db.submission]){model.count.mockResolvedValue(0);model.findMany.mockResolvedValue([]);}
 db.exam.findUnique.mockResolvedValue(null);db.submission.findUnique.mockResolvedValue(null);
});
describe('private administrative read authority',()=>{
 for(const [name,handler,path] of routes){
  const run=()=>handler(new NextRequest('http://localhost'+path));
  it('refuses '+name+' after a concurrent credential change',async()=>{
   db.$queryRaw.mockResolvedValue([{id:'qa-admin',phone:'qa-phone',role:'ADMIN',passwordHash:'new-fake'}]);
   const res=await run();expect(res.status).toBe(401);expect((await res.json()).code).toBe('AUTH_SESSION_INVALID');expect(res.headers.get('cache-control')).toContain('no-store');
   expect(db.user.findMany).not.toHaveBeenCalled();expect(db.submission.findMany).not.toHaveBeenCalled();expect(db.exam.findMany).not.toHaveBeenCalled();expect(db.exam.findUnique).not.toHaveBeenCalled();expect(db.submission.findUnique).not.toHaveBeenCalled();expect(db.user.count).not.toHaveBeenCalled();
  });
  it('refuses '+name+' after actor demotion',async()=>{
   db.$queryRaw.mockResolvedValue([{id:'qa-admin',phone:'qa-phone',role:'USER',passwordHash:'old-fake'}]);
   const res=await run();expect(res.status).toBe(403);expect(res.headers.get('cache-control')).toContain('no-store');
   expect(db.user.findMany).not.toHaveBeenCalled();expect(db.submission.findMany).not.toHaveBeenCalled();expect(db.exam.findMany).not.toHaveBeenCalled();expect(db.exam.findUnique).not.toHaveBeenCalled();expect(db.submission.findUnique).not.toHaveBeenCalled();expect(db.user.count).not.toHaveBeenCalled();
  });
  it('allows current '+name+' only in a consistent snapshot',async()=>{
   db.$queryRaw.mockResolvedValue([{id:'qa-admin',phone:'qa-phone',role:'ADMIN',passwordHash:'old-fake'}]);
   const res=await run();expect([200,404]).toContain(res.status);expect(res.headers.get('cache-control')).toContain('no-store');
   expect(db.$transaction).toHaveBeenCalledTimes(1);expect(db.$transaction.mock.calls[0][1]).toMatchObject({isolationLevel:'RepeatableRead'});
   expect(db.$queryRaw.mock.calls[0][0].sql).toContain('FOR SHARE');
  });
 }
});
