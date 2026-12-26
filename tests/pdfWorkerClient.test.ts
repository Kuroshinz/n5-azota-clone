import {describe,it,expect,vi,afterEach} from 'vitest';
import {extractPdfInBrowser} from '../src/parser/pdfWorkerClient';
function setup(){
 const controller=new AbortController(),progress=vi.fn();
 const worker={postMessage:vi.fn(),terminate:vi.fn(),onmessage:null as ((e:any)=>void)|null,onerror:null,onmessageerror:null};
 const promise=extractPdfInBrowser(new ArrayBuffer(4),progress,controller.signal,()=>worker as unknown as Worker,100);
 return {worker,promise,controller,progress,send:(data:unknown)=>worker.onmessage?.({data})};
}
describe('PDF worker lifecycle and progress',()=>{
 afterEach(()=>vi.useRealTimers());
 it('delivers progress without completing; validates and terminates after success',async()=>{
  const {worker,promise,send,progress}=setup();
  send({kind:'progress',message:'QA page'});expect(progress).toHaveBeenCalledWith('QA page');expect(worker.terminate).not.toHaveBeenCalled();
  const result={rawText:'QA',pageCount:1,questionCount:0};send({kind:'success',result});
  await expect(promise).resolves.toEqual(result);expect(worker.terminate).toHaveBeenCalledTimes(1);
 });
 it('refuses a malformed result or out-of-policy page count',async()=>{
  const {worker,promise,send}=setup();send({kind:'success',result:{rawText:'QA',pageCount:301,questionCount:0}});
  await expect(promise).rejects.toThrow('Không thể đọc');expect(worker.terminate).toHaveBeenCalledTimes(1);
 });
 it('does not emit stale progress after abort',async()=>{
  const {worker,promise,controller,progress}=setup(),late=worker.onmessage;
  const rejected=expect(promise).rejects.toMatchObject({name:'AbortError'});controller.abort();late?.({data:{kind:'progress',message:'stale'}});
  await rejected;expect(progress).not.toHaveBeenCalled();expect(worker.terminate).toHaveBeenCalledTimes(1);
 });
 it('deadline terminates without fallback',async()=>{
  vi.useFakeTimers();const {worker,promise}=setup();
  const rejected=expect(promise).rejects.toMatchObject({status:422});await vi.advanceTimersByTimeAsync(100);await rejected;
  expect(worker.terminate).toHaveBeenCalledTimes(1);
 });
});
