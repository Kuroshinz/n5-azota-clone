import {beforeEach,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
const state=vi.hoisted(()=>({actor:null as null|{userId:string},issue:vi.fn(),getActor:vi.fn()}));
vi.mock('@/server/authService',()=>({getAuthUser:state.getActor}));
vi.mock('@/server/examPin',()=>({issue:state.issue}));
import {POST} from '@/app/api/auth/exam-access/route';
const request=(expected?:string)=>new NextRequest('http://localhost/api/auth/exam-access',{method:'POST',
 headers:expected===undefined?{}:{'x-zenox-expected-user':expected},body:JSON.stringify({id:'qa-paper',pin:'QA-only'})});
beforeEach(()=>{vi.clearAllMocks();state.getActor.mockResolvedValue(null);state.issue.mockResolvedValue('qa-ticket');});
it('rejects changed account or guest before PIN validation / migration',async()=>{
 for(const [actor,expected] of [[{userId:'B'},'A'],[{userId:'B'},''],[null,'A']] as const){
  state.getActor.mockResolvedValue(actor);
  const r=await POST(request(expected));if(!actor){expect(r.status).toBe(401);continue;}expect(r.status).toBe(409);expect((await r.json()).code).toBe('EXAM_EDITOR_IDENTITY_CHANGED');expect(r.headers.get('cache-control')).toContain('no-store');
 }
 expect(state.issue).not.toHaveBeenCalled();
});
it('requires authentication for PIN entry with or without an identity header',async()=>{
 state.getActor.mockResolvedValue({userId:'A'});expect((await POST(request('A'))).status).toBe(200);
  expect((await POST(request())).status).toBe(200);
  state.getActor.mockResolvedValue(null);
  expect((await POST(request(''))).status).toBe(401);
  expect((await POST(request())).status).toBe(401);
  expect(state.issue).toHaveBeenCalledTimes(2);
});
