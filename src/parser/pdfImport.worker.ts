import {PDFParse} from 'pdf-parse';
import {extractTextFromPdf,type ExtractedPdfResult} from './pdfExtractor';
import {DocumentBoundaryError} from './documentLimits';

type Reply={kind:'success';result:ExtractedPdfResult}|{kind:'progress';message:string}|{kind:'boundary';status:413|422;message:string}|{kind:'failure'};
const scope=self as unknown as {
  onmessage:((event:MessageEvent<{buffer:ArrayBuffer}>)=>void)|null;
  postMessage:(reply:Reply)=>void;
};
scope.onmessage=async event=>{
  let engine:Worker|undefined;
  try{
    // Always the bundled same-origin PDF engine, never a CDN.
    const url=new URL('/pdf.worker.min.mjs',self.location.origin).href;
    PDFParse.setWorker(url);
    // PDF.js otherwise uses window.location when creating the engine, but
    // the outer dedicated worker has no window. Bind an explicit local port.
    const options=(globalThis as unknown as {pdfjs?:{GlobalWorkerOptions?:{workerPort:Worker|null}}}).pdfjs?.GlobalWorkerOptions;
    if(!options)throw new Error('PDF engine options unavailable');
    engine=new Worker(url,{type:'module',name:'zenox-pdf-engine'});
    options.workerPort=engine;
    const result=await extractTextFromPdf(event.data.buffer,message=>scope.postMessage({kind:'progress',message}));
    scope.postMessage({kind:'success',result});
  }catch(error){
    // QA diagnostic only: synthetic fixture, do not merge this trace.
    console.warn("[QA PDF worker diagnostic]",error instanceof Error?error.message:String(error));
    if(error instanceof DocumentBoundaryError)scope.postMessage({kind:'boundary',status:error.status,message:error.message});
    else scope.postMessage({kind:'failure'});
  }finally{engine?.terminate();}
};
