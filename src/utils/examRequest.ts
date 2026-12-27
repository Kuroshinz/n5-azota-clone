/** A stalled acknowledgement must not trap the only copy of an answer sheet.
 * This is a client wait boundary, NOT a server-side cancellation guarantee.
 * Callers retain their signed pending draft and use the same attempt on retry.
 */
export const EXAM_ACK_TIMEOUT_MS = 12_000;

export async function examRequestJson(url:string,init:RequestInit,timeoutMs=EXAM_ACK_TIMEOUT_MS) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(new DOMException('Exam acknowledgement timed out','TimeoutError')),timeoutMs);
  try{
    const response=await fetch(url,{...init,signal:controller.signal});
    // The timer must cover reading the response body, not just response headers.
    const data=await response.json();
    controller.signal.throwIfAborted();
    return {response,data};
  }finally{clearTimeout(timer);}
}
