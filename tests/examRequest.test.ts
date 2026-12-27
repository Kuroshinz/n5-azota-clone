import {afterEach,describe,expect,it,vi} from 'vitest';
import {examRequestJson,EXAM_ACK_TIMEOUT_MS} from '../src/utils/examRequest';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

function waitForAbort(signal:AbortSignal):Promise<never>{
  return new Promise((_,reject)=>{
    if(signal.aborted)reject(signal.reason);
    else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  });
}

describe('exam acknowledgement wait boundary',()=>{
  it('aborts an unanswered request without inventing a server result',async()=>{
    vi.useFakeTimers();
    let signal:AbortSignal|undefined;
    vi.stubGlobal('fetch',vi.fn((_url:string,init:RequestInit)=>{
      signal=init.signal!;return waitForAbort(signal);
    }));
    const outcome=examRequestJson('/api/submissions',{method:'POST',body:'exact payload'});
    const rejected=expect(outcome).rejects.toMatchObject({name:'TimeoutError'});
    await vi.advanceTimersByTimeAsync(EXAM_ACK_TIMEOUT_MS-1);expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);await rejected;
    expect(signal?.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);
  });
  it('keeps the timeout active while reading a stalled response body',async()=>{
    vi.useFakeTimers();
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>({
      ok:true,json:()=>waitForAbort(init.signal!),
    })));
    const outcome=examRequestJson('/api/submissions/recover',{method:'POST'});
    const rejected=expect(outcome).rejects.toMatchObject({name:'TimeoutError'});
    await vi.advanceTimersByTimeAsync(EXAM_ACK_TIMEOUT_MS);await rejected;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('preserves verified HTTP responses and removes the timer on success or rejection',async()=>{
    vi.useFakeTimers();
    const response=new Response(JSON.stringify({success:false}),{status:409});
    const fetchMock=vi.fn().mockResolvedValueOnce(response).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch',fetchMock);
    await expect(examRequestJson('/api/submissions',{method:'POST'})).resolves.toEqual({response,data:{success:false}});
    expect(vi.getTimerCount()).toBe(0);
    await expect(examRequestJson('/api/submissions',{method:'POST'})).rejects.toThrow('offline');
    expect(vi.getTimerCount()).toBe(0);
  });
});
