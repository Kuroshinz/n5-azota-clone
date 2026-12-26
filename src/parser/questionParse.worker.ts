import {parseExamText} from './examParser';
import {checkDocumentText} from './documentLimits';
import type {Question} from '../types/exam';
type Reply={kind:'success';questions:Question[]}|{kind:'failure'};
const scope=self as unknown as {onmessage:((event:MessageEvent<{text:string}>)=>void)|null;postMessage:(reply:Reply)=>void};
scope.onmessage=event=>{
  try{
    const text=event.data.text;
    checkDocumentText(text.length);
    scope.postMessage({kind:'success',questions:parseExamText(text).questions});
  }catch{scope.postMessage({kind:'failure'});}
};
