import {runDocumentWorker} from './documentWorkerClient';
import {MAX_PDF_PAGES} from './documentLimits';
import type {ExtractedPdfResult} from './pdfExtractor';

export const PDF_WORKER_TIMEOUT_MS=45_000;
const createWorker=()=>new Worker(new URL('./pdfImport.worker.ts',import.meta.url),{name:'zenox-pdf-import'});
function isResult(value:unknown):value is ExtractedPdfResult{
  const result=value as ExtractedPdfResult|null;
  return !!result&&typeof result.rawText==='string'&&Number.isSafeInteger(result.pageCount)&&result.pageCount>=1&&result.pageCount<=MAX_PDF_PAGES&&
    Number.isSafeInteger(result.questionCount)&&result.questionCount>=0;
}
export function extractPdfInBrowser(
  buffer:ArrayBuffer,onProgress?:(message:string)=>void,signal?:AbortSignal,factory:()=>Worker=createWorker,timeoutMs=PDF_WORKER_TIMEOUT_MS,
):Promise<ExtractedPdfResult>{
  return runDocumentWorker(buffer,signal,factory,{name:'PDF',validate:isResult,timeoutMs,onProgress});
}
