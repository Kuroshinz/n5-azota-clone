import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {extractDocxInBrowser} from '../src/parser/docxWorkerClient';
class FixtureWorker {
  onmessage:((e:any)=>void)|null=null;
  onerror:((e:any)=>void)|null=null;
  onmessageerror:((e:any)=>void)|null=null;
  postMessage=vi.fn();
  terminate=vi.fn();
  reply(data:unknown){this.onmessage?.({data});}
}
describe('single-use document worker lifecycle',()=>{
  beforeEach(()=>vi.useFakeTimers());
  afterEach(()=>vi.useRealTimers());
  const setup=()=>{
    const worker=new FixtureWorker(),controller=new AbortController(),buffer=new ArrayBuffer(4);
    const promise=extractDocxInBrowser(buffer,controller.signal,()=>worker as unknown as Worker,100);
    return {worker,controller,buffer,promise};
  };
  it('transfers the input and terminates on successful result',async()=>{
    const {worker,buffer,promise}=setup();
    expect(worker.postMessage).toHaveBeenCalledWith({buffer},[buffer]);
    worker.reply({kind:'success',result:{rawText:'QA',imageCount:1}});
    await expect(promise).resolves.toEqual({rawText:'QA',imageCount:1});
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.onmessage).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('terminates immediately on cancel and ignores late messages',async()=>{
    const {worker,controller,promise}=setup(),late=worker.onmessage;
    const rejection=expect(promise).rejects.toMatchObject({name:'AbortError'});
    controller.abort();late?.({data:{kind:'success',result:{rawText:'stale',imageCount:0}}});
    await rejection;expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('timeout becomes a document boundary error, not a fallback retry',async()=>{
    const {worker,promise}=setup();
    const rejection=expect(promise).rejects.toMatchObject({status:422});
    await vi.advanceTimersByTimeAsync(100);await rejection;
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('preserves boundary status across the worker message',async()=>{
    const {worker,promise}=setup();
    worker.reply({kind:'boundary',status:413,message:'Tài liệu vượt giới hạn.'});
    await expect(promise).rejects.toMatchObject({status:413,message:'Tài liệu vượt giới hạn.'});
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed worker result and terminates',async()=>{
    const {worker,promise}=setup();
    worker.reply({kind:'success',result:{rawText:'QA',imageCount:-1}});
    await expect(promise).rejects.toThrow('Không thể đọc');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it('does not start a worker after prior cancellation',async()=>{
    const controller=new AbortController(),factory=vi.fn();controller.abort();
    await expect(extractDocxInBrowser(new ArrayBuffer(4),controller.signal,factory)).rejects.toMatchObject({name:'AbortError'});
    expect(factory).not.toHaveBeenCalled();
  });
});
