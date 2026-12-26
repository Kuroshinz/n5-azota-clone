import {runDocumentWorker} from './documentWorkerClient';
import type {ExtractedDocxResult} from './wordExtractor';

export const DOCX_WORKER_TIMEOUT_MS=45_000;
const createWorker=()=>new Worker(new URL('./docxImport.worker.ts',import.meta.url),{name:'zenox-docx-import'});
function isResult(value:unknown):value is ExtractedDocxResult{
  const result=value as ExtractedDocxResult|null;
  return !!result&&typeof result.rawText==='string'&&Number.isSafeInteger(result.imageCount)&&result.imageCount>=0;
}
export function extractDocxInBrowser(
  buffer:ArrayBuffer,signal?:AbortSignal,factory:()=>Worker=createWorker,timeoutMs=DOCX_WORKER_TIMEOUT_MS,
):Promise<ExtractedDocxResult>{
  return runDocumentWorker(buffer,signal,factory,{name:'Word',validate:isResult,timeoutMs});
}
