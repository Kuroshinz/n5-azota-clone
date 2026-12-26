import {afterEach,describe,expect,it,vi} from 'vitest';
import {confirmCurrentShare,type ShareSnapshot} from '@/utils/currentExamShare';
const snapshot:ShareSnapshot={id:'qa fake',title:'QA',durationMinutes:10,totalQuestions:1,isPublic:false,editRevision:'revision-a'};
afterEach(()=>vi.unstubAllGlobals());
describe('current exam sharing',()=>{
  it('binds the read to the current actor and revision',async()=>{
    const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({success:true,isAuthor:true,exam:snapshot})});
    vi.stubGlobal('fetch',fetcher);
    expect(await confirmCurrentShare('teacher-a',snapshot)).toEqual(snapshot);
    expect(fetcher).toHaveBeenCalledWith('/api/exams/qa%20fake',{cache:'no-store',headers:{'x-zenox-expected-user':'teacher-a'}});
  });
  it.each([
    {success:true,isAuthor:false,exam:snapshot},
    {success:true,isAuthor:true,exam:{...snapshot,editRevision:'revision-b'}},
    {success:true,isAuthor:true,exam:{...snapshot,isPublic:true}},
    {success:true,isAuthor:true,exam:{...snapshot,title:'Other'}},
    {success:true,isAuthor:true,exam:{...snapshot,editRevision:undefined}},
    {success:false,isAuthor:true,exam:snapshot},
  ])('rejects mismatched or incomplete response %#',async(data)=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>data}));
    expect(await confirmCurrentShare('teacher-a',snapshot)).toBeNull();
  });
  it('fails closed on HTTP or network errors',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce({ok:false}).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch',fetcher);
    expect(await confirmCurrentShare('teacher-a',snapshot)).toBeNull();
    expect(await confirmCurrentShare('teacher-a',snapshot)).toBeNull();
  });
});
