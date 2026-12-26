import {checkDocumentText,DocumentBoundaryError} from './documentLimits';
import type {Question} from '../types/exam';

export const QUESTION_WORKER_TIMEOUT_MS=30_000;
export const LARGE_QUESTION_SOURCE_CHARS=64*1024;
const createWorker=()=>new Worker(new URL('./questionParse.worker.ts',import.meta.url),{name:'zenox-question-parser'});

type Reply={kind:'success';questions:Question[]}|{kind:'failure'};
/** Terminate the one-shot parser on every outcome. Never fall back to an
 * expensive synchronous parse on error: the source remains available. */
export async function parseQuestionsInBrowser(
  text:string,signal?:AbortSignal,factory:()=>Worker=createWorker,timeoutMs=QUESTION_WORKER_TIMEOUT_MS,
):Promise<Question[]>{
  signal?.throwIfAborted();checkDocumentText(text.length);
  const worker=factory();
  return new Promise((resolve,reject)=>{
    let done=false,timer:ReturnType<typeof setTimeout>|undefined;
    const cleanup=()=>{
      if(done)return false;done=true;
      if(timer!==undefined)clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;worker.terminate();return true;
    };
    const fail=(error:unknown)=>{if(cleanup())reject(error);};
    const abort=()=>fail(signal?.reason??new DOMException('Đã hủy phân tích.','AbortError'));
    const message='Không thể phân tích câu hỏi trong tiến trình riêng. Hãy thử lại hoặc chia nhỏ nội dung.';
    worker.onmessage=(event:MessageEvent<Reply>)=>{
      const reply=event.data;
      if(reply?.kind!=='success'||!Array.isArray(reply.questions)){fail(new Error(message));return;}
      if(cleanup())resolve(reply.questions);
    };
    worker.onerror=event=>{event.preventDefault();fail(new Error(message));};
    worker.onmessageerror=()=>fail(new Error(message));
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted){abort();return;}
    timer=setTimeout(()=>fail(new DocumentBoundaryError(422,'Phân tích câu hỏi quá thời gian an toàn (30 giây). Hãy chia nhỏ nội dung.')),timeoutMs);
    try{worker.postMessage({text});}catch(error){fail(error);}
  });
}
