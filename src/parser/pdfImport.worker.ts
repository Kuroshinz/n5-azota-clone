import {PDFParse} from 'pdf-parse';
import {extractTextFromPdf,type ExtractedPdfResult} from './pdfExtractor';
import {DocumentBoundaryError} from './documentLimits';

type Reply={kind:'success';result:ExtractedPdfResult}|{kind:'progress';message:string}|{kind:'boundary';status:413|422;message:string}|{kind:'failure'};
const scope=self as unknown as {
  onmessage:((event:MessageEvent<{buffer:ArrayBuffer}>)=>void)|null;
  postMessage:(reply:Reply)=>void;
};
scope.onmessage=async event=>{
  try{
    // Always the bundled same-origin PDF engine, never a CDN.
    PDFParse.setWorker(new URL('/pdf.worker.min.mjs',self.location.origin).href);
    const result=await extractTextFromPdf(event.data.buffer,message=>scope.postMessage({kind:'progress',message}));
    scope.postMessage({kind:'success',result});
  }catch(error){
    if(error instanceof DocumentBoundaryError)scope.postMessage({kind:'boundary',status:error.status,message:error.message});
    else scope.postMessage({kind:'failure'});
  }
};
