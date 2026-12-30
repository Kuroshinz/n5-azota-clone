import {beforeEach,describe,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
const state=vi.hoisted(()=>({viewer:null as null|{userId:string;role:string;fullName:string},paper:vi.fn(),submission:vi.fn(),rows:vi.fn()}));
vi.mock('@/server/authService',()=>({getAuthUser:async()=>state.viewer,isAdminOrOwner:(u:any)=>u?.role==='ADMIN'}));
vi.mock('@/server/examReadSnapshot',()=>({withExamRead:async(viewer:any,fn:any)=>fn({},viewer)}));
vi.mock('@/server/examService',()=>({examService:{getExam:state.paper,getSubmission:state.submission,getLeaderboardRows:state.rows}}));
import {GET as detail} from '@/app/api/submissions/[id]/route';
import {GET as board} from '@/app/api/exams/[id]/leaderboard/route';
const req=(path:string,expected?:string)=>new NextRequest('http://localhost'+path,{headers:expected===undefined?{}:{'x-zenox-expected-user':expected}});
const paper={id:'paper',title:'QA',authorId:'teacher',questions:[],isPublic:true,settings:{showResultAfterSubmit:'score_and_answers'}};
const guest={id:'sub',examId:'paper',userId:null,studentName:'QA Guest',score:10,totalScore:10,answers:{},submittedAt:new Date().toISOString()};
beforeEach(()=>{vi.clearAllMocks();state.viewer=null;state.paper.mockResolvedValue(paper);state.submission.mockResolvedValue(guest);state.rows.mockResolvedValue([{...guest,id:'account-sub',userId:'learner'}]);});
describe('bound result and leaderboard reads',()=>{
 for(const [label,viewer,expected] of [
  ['different valid manager',{userId:'admin',role:'ADMIN',fullName:'QA'},'teacher'],
  ['guest page switched to valid manager',{userId:'admin',role:'ADMIN',fullName:'QA'},''],
  ['signed in page switched to guest',null,'teacher'],
 ] as const){
  it('refuses '+label+' before private data',async()=>{
   state.viewer=viewer;
   for(const res of [await detail(req('/api/submissions/sub',expected),{params:{id:'sub'}}),await board(req('/api/exams/paper/leaderboard',expected),{params:{id:'paper'}})]){
    expect(res.status).toBe(409);const body=await res.json();expect(body.code).toBe('RESULT_IDENTITY_CHANGED');
    for(const key of ['exam','submission','leaderboard'])expect(body).not.toHaveProperty(key);
    expect(res.headers.get('cache-control')).toContain('no-store');
   }
   expect(state.paper).not.toHaveBeenCalled();expect(state.submission).not.toHaveBeenCalled();expect(state.rows).not.toHaveBeenCalled();
  });
 }
 it('supports explicitly bound guest result and public board, as well as unchanged legacy links', async()=>{
  for(const expected of ['',undefined]){
   const result=await detail(req('/api/submissions/sub',expected),{params:{id:'sub'}});expect(result.status).toBe(200);expect((await result.json()).submission.id).toBe('sub');
   const rank=await board(req('/api/exams/paper/leaderboard',expected),{params:{id:'paper'}});expect(rank.status).toBe(200);expect((await rank.json()).leaderboard).toHaveLength(1);
  }
 });
});
