import {checkDocumentInput,checkDocumentText,DocumentBoundaryError} from './documentLimits';
import type {DocxWorkerReply,DocxWorkerRequest} from './docxWorkerProtocol';
import type {ExtractedDocxResult} from './wordExtractor';

export const DOCX_WORKER_TIMEOUT_MS=45_000;

// Keep the URL literal here so Next/Webpack bundles a dedicated worker.
const createWorker=()=>new Worker(new URL('./docxImport.worker.ts',import.meta.url),{name:'zenox-docx-import'});

/** Never run synchronous DOCX extraction on the UI thread. A single-use
 * worker is terminated on every completion path, including cancel/timeout.
 * The original File remains available for the existing authenticated fallback.
 */
export async function extractDocxInBrowser(
  buffer:ArrayBuffer,signal?:AbortSignal,
  factory:()=>Worker=createWorker,
  timeoutMs=DOCX_WORKER_TIMEOUT_MS,
):Promise<ExtractedDocxResult>{
  signal?.throwIfAborted();
  checkDocumentInput(buffer.byteLength);
  if(typeof Worker==='undefined'&&factory===createWorker)throw new Error('Trình duyệt không hỗ trợ đọc Word trong tiến trình riêng.');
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
    worker.onmessage=(event:MessageEvent<DocxWorkerReply>)=>{
      const reply=event.data;
      try{
        if(reply?.kind==='boundary'&&(reply.status===413||reply.status===422)&&typeof reply.message==='string'&&reply.message.length<=500){
          throw new DocumentBoundaryError(reply.status,reply.message);
        }
        if(reply?.kind!=='success'||typeof reply.result?.rawText!=='string'||
          !Number.isSafeInteger(reply.result.imageCount)||reply.result.imageCount<0){
          throw new Error('Không thể đọc tài liệu Word trong tiến trình riêng.');
        }
        checkDocumentText(reply.result.rawText.length);
        if(cleanup())resolve(reply.result);
      }catch(error){fail(error);}
    };
    worker.onerror=event=>{event.preventDefault();fail(new Error('Không thể khởi chạy tiến trình đọc Word.'));};
    worker.onmessageerror=()=>fail(new Error('Không thể nhận kết quả đọc Word.'));
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted){abort();return;}
    timer=setTimeout(()=>fail(new DocumentBoundaryError(422,'Đọc Word quá thời gian an toàn (45 giây). Hãy chia tài liệu thành các tệp nhỏ hơn.')),timeoutMs);
    try{
      const request:DocxWorkerRequest={buffer};
      worker.postMessage(request,[buffer]); // no extra copy or retained source buffer
    }catch(error){fail(error);}
  });
}
