'use client';
import {useEffect,useMemo,useState} from 'react';
import {parseExamText} from '../parser/examParser';
import {LARGE_QUESTION_SOURCE_CHARS,parseQuestionsInBrowser} from '../parser/questionWorkerClient';
import type {Question} from '../types/exam';

const EMPTY:Question[]=[];
type Result={source:string;kind:'success';questions:Question[]}|{source:string;kind:'failure';message:string};

/** The current source is part of the receipt. An older worker result can
 * never authorize publishing or replacing the current question set. */
export function useParsedExamSource(source:string,actor:string|null){
  const large=source.length>=LARGE_QUESTION_SOURCE_CHARS;
  const synchronous=useMemo(()=>large?null:parseExamText(source).questions,[large,source]);
  const [result,setResult]=useState<(Result&{actor:string;retry:number})|null>(null);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!large||!actor||(result?.source===source&&result.actor===actor&&result.retry===retry))return;
    const controller=new AbortController();
    // Wait briefly for successive input events before allocating a worker.
    const timer=setTimeout(()=>{
      void parseQuestionsInBrowser(source,controller.signal).then(questions=>{
        if(!controller.signal.aborted)setResult({actor,retry,source,kind:'success',questions});
      }).catch(error=>{
        if(!controller.signal.aborted)setResult({actor,retry,source,kind:'failure',message:error instanceof Error?error.message:'Không thể phân tích nội dung.'});
      });
    },150);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[large,source,actor,retry,result]);
  const current=result?.source===source&&result.actor===actor&&result.retry===retry?result:null;
  return {
    questions:synchronous??(current?.kind==='success'?current.questions:EMPTY),
    pending:large&&!current,
    error:large&&current?.kind==='failure'?current.message:'',
    retry:()=>setRetry(value=>value+1),
    accept:(nextSource:string,questions:Question[])=>{if(actor)setResult({actor,retry,source:nextSource,kind:'success',questions});},
  };
}
