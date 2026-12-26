import {checkDocumentInput,checkDocumentText,DocumentBoundaryError} from './documentLimits';

type WorkerResult={rawText:string};
type WorkerReply<T>=
  | {kind:'success';result:T}
  | {kind:'boundary';status:413|422;message:string}
  | {kind:'failure'}
  | {kind:'progress';message:string};

interface WorkerPolicy<T extends WorkerResult>{
  name:'Word'|'PDF';
  validate:(value:unknown)=>value is T;
  timeoutMs:number;
  onProgress?:(message:string)=>void;
}

/** Single-use browser worker, with transferable input, strict reply contract
 * and cleanup on every completion path. A resource-limit rejection cannot
 * silently turn into a second expensive server parse.
 */
export async function runDocumentWorker<T extends WorkerResult>(
  buffer:ArrayBuffer,signal:AbortSignal|undefined,factory:()=>Worker,policy:WorkerPolicy<T>,
):Promise<T>{
  signal?.throwIfAborted();
  checkDocumentInput(buffer.byteLength);
  const worker=factory();
  return new Promise((resolve,reject)=>{
    let done=false,timer:ReturnType<typeof setTimeout>|undefined;
    const cleanup=()=>{
      if(done)return false;
      done=true;
      if(timer!==undefined)clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      worker.onmessage=null;
      worker.onerror=null;
      worker.onmessageerror=null;
      worker.terminate();
      return true;
    };
    const fail=(error:unknown)=>{if(cleanup())reject(error);};
    const abort=()=>fail(signal?.reason??new DOMException('Đã hủy đọc tài liệu.','AbortError'));
    worker.onmessage=(event:MessageEvent<WorkerReply<T>>)=>{
      if(done)return;
      const reply=event.data;
      try{
        if(reply?.kind==='progress'&&typeof reply.message==='string'&&reply.message.length<=500){
          policy.onProgress?.(reply.message);
          return;
        }
        if(reply?.kind==='boundary'&&(reply.status===413||reply.status===422)&&typeof reply.message==='string'&&reply.message.length<=500){
          throw new DocumentBoundaryError(reply.status,reply.message);
        }
        if(reply?.kind!=='success'||!policy.validate(reply.result)){
          throw new Error('Không thể đọc tài liệu '+policy.name+' trong tiến trình riêng.');
        }
        checkDocumentText(reply.result.rawText.length);
        if(cleanup())resolve(reply.result);
      }catch(error){fail(error);}
    };
    worker.onerror=event=>{console.warn("[QA document worker diagnostic]",event.message,event.filename,event.lineno);event.preventDefault();fail(new Error('Không thể khởi chạy tiến trình đọc '+policy.name+'.'));};
    worker.onmessageerror=()=>fail(new Error('Không thể nhận kết quả đọc '+policy.name+'.'));
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted){abort();return;}
    timer=setTimeout(()=>fail(new DocumentBoundaryError(422,'Đọc '+policy.name+' quá thời gian an toàn (45 giây). Hãy chia tài liệu thành các tệp nhỏ hơn.')),policy.timeoutMs);
    try{worker.postMessage({buffer},[buffer]);}catch(error){fail(error);}
  });
}
