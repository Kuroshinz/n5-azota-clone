import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {parseQuestionsInBrowser} from '../src/parser/questionWorkerClient';
import {MAX_DOCUMENT_TEXT_CHARS} from '../src/parser/documentLimits';
class FakeWorker{
  onmessage:((event:{data:unknown})=>void)|null=null;
  onerror=null;onmessageerror=null;
  postMessage=vi.fn();terminate=vi.fn();
  reply(data:unknown){this.onmessage?.({data});}
}
const setup=()=>{const worker=new FakeWorker(),controller=new AbortController();return {worker,controller,promise:parseQuestionsInBrowser('QA',controller.signal,()=>worker as unknown as Worker,100)};};
describe('terminable question source worker',()=>{
  beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
  it('returns complete questions and terminates',async()=>{
    const {worker,promise}=setup();worker.reply({kind:'success',questions:[{id:1,content:'QA'}]});
    expect(await promise).toEqual([{id:1,content:'QA'}]);expect(worker.terminate).toHaveBeenCalledTimes(1);expect(worker.postMessage).toHaveBeenCalledWith({text:'QA'});
  });
  it('ignores late results after cancel',async()=>{
    const {worker,promise,controller}=setup(),late=worker.onmessage;
    const rejection=expect(promise).rejects.toMatchObject({name:'AbortError'});controller.abort();
    late?.({data:{kind:'success',questions:[{id:9}]}});await rejection;expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('times out without synchronous fallback',async()=>{
    const {worker,promise}=setup();const rejection=expect(promise).rejects.toMatchObject({status:422});
    await vi.advanceTimersByTimeAsync(100);await rejection;expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects invalid replies',async()=>{
    const {worker,promise}=setup();worker.reply({kind:'success',questions:null});
    await expect(promise).rejects.toThrow('Không thể phân tích');expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects over-limit source without starting worker',async()=>{
    const factory=vi.fn();await expect(parseQuestionsInBrowser('X'.repeat(MAX_DOCUMENT_TEXT_CHARS+1),undefined,factory)).rejects.toMatchObject({status:413});expect(factory).not.toHaveBeenCalled();
  });
});
