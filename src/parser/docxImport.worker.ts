import {extractTextAndImagesFromDocx} from './wordExtractor';
import {DocumentBoundaryError} from './documentLimits';
import type {DocxWorkerRequest,DocxWorkerReply} from './docxWorkerProtocol';

// This module is dedicated to one import. It runs away from the teacher UI
// even during synchronous XML/OMML, image or ZIP processing.
const scope=self as unknown as {
  onmessage:((event:MessageEvent<DocxWorkerRequest>)=>void)|null;
  postMessage:(reply:DocxWorkerReply)=>void;
};
scope.onmessage=async event=>{
  try{
    const result=await extractTextAndImagesFromDocx(event.data.buffer);
    scope.postMessage({kind:'success',result});
  }catch(error){
    if(error instanceof DocumentBoundaryError){
      scope.postMessage({kind:'boundary',status:error.status,message:error.message});
    }else{
      scope.postMessage({kind:'failure'});
    }
  }
};
