'use client';
import React,{memo,useCallback,useRef} from 'react';
import {ChevronLeft,ChevronRight,Layers,List} from 'lucide-react';
import {QuestionCard} from './QuestionCard';
import type {Question,StudentAnswerValue,SubQuestionItem} from '@/types/exam';

export type ExamViewMode='all'|'single';
export type ExamFontSize='normal'|'large'|'xlarge';
export function ExamViewControls({mode,fontSize,onMode,onSize}:{mode:ExamViewMode;fontSize:ExamFontSize;onMode:(value:ExamViewMode)=>void;onSize:(value:ExamFontSize)=>void}){
  return <div className="flex flex-wrap items-center justify-end gap-2">
    <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200" role="group" aria-label="Cỡ chữ">
      {(['normal','large','xlarge'] as const).map((value,i)=><button key={value} type="button" aria-pressed={fontSize===value} aria-label={['Cỡ chữ tiêu chuẩn (100%)','Cỡ chữ lớn (115%)','Cỡ chữ rất lớn (130%)'][i]} title={['Cỡ chữ tiêu chuẩn (100%)','Cỡ chữ lớn (115%)','Cỡ chữ rất lớn (130%)'][i]} onClick={()=>onSize(value)} className={'px-2 py-1 rounded-lg text-xs font-bold cursor-pointer '+(fontSize===value?'bg-white text-indigo-700 shadow-xs':'text-slate-500 hover:text-slate-800')}>{['A','A+','A++'][i]}</button>)}
    </div>
    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200" role="group" aria-label="Kiểu làm bài">
      {(['all','single'] as const).map(value=><button key={value} type="button" aria-label={value==='all'?'Xem tất cả':'Tập trung từng câu'} aria-pressed={mode===value} onClick={()=>onMode(value)} className={'flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer '+(mode===value?'bg-white text-indigo-700 shadow-xs':'text-slate-500 hover:text-slate-800')}>{value==='all'?<List size={15}/>:<Layers size={15}/>}<span className="hidden sm:inline">{value==='all'?'Xem tất cả':'Tập trung từng câu'}</span></button>)}
    </div>
  </div>;
}
type Handlers={
  onAnswer:(qid:number,value:StudentAnswerValue|undefined)=>void;
  onTrueFalse:(qid:number,key:SubQuestionItem['key'],value:boolean)=>void;
  onFlag:(qid:number)=>void;
  onAudio?:(q:Question)=>void;
};
type SheetProps=Handlers&{questions:Question[];answers:Record<number,StudentAnswerValue>;flaggedIds:Set<number>;mode:ExamViewMode;index:number;onNavigate:(index:number)=>void;fontSize:ExamFontSize;readOnly:boolean;answerTooLong:(value:StudentAnswerValue|undefined)=>boolean;audioPlays?:Record<number,number>};
type CardProps=Handlers&{question:Question;number:number;answer:StudentAnswerValue|undefined;flagged:boolean;tooLong:boolean;readOnly:boolean;fontSize:ExamFontSize;audioCount:number|undefined};

/** A ticking timer or an answer to another question must not rerender its
 * formula/image tree. Stable per-sheet dispatchers still call the latest
 * owning session so draft checks and deadlines remain authoritative. */
const TakingCard=memo(function TakingCard({question,number,answer,flagged,tooLong,readOnly,fontSize,audioCount,onAnswer,onTrueFalse,onFlag,onAudio}:CardProps){
  return <QuestionCard question={question} displayNumber={number} selectedOption={answer} isFlagged={flagged} answerTooLong={tooLong}
    onSelectOption={v=>onAnswer(question.id,v)} onClearAnswer={()=>onAnswer(question.id,undefined)} onSelectTrueFalse={(key,value)=>onTrueFalse(question.id,key,value)}
    onToggleFlag={()=>onFlag(question.id)} audioPlayCount={audioCount} onAudioCompleted={onAudio?()=>onAudio(question):undefined}
    readOnly={readOnly} audioDisabled={readOnly} showAnswer={false} fontSize={fontSize}/>;
});
export function ExamQuestionSheet(props:SheetProps){
  const latest=useRef(props);latest.current=props;
  const onAnswer=useCallback<Handlers['onAnswer']>((id,v)=>latest.current.onAnswer(id,v),[]);
  const onTrueFalse=useCallback<Handlers['onTrueFalse']>((id,k,v)=>latest.current.onTrueFalse(id,k,v),[]);
  const onFlag=useCallback<Handlers['onFlag']>(id=>latest.current.onFlag(id),[]);
  const onAudio=useCallback<NonNullable<Handlers['onAudio']>>(q=>latest.current.onAudio?.(q),[]);
  const {questions,answers,flaggedIds,mode,index,onNavigate,fontSize,readOnly,answerTooLong,audioPlays}=props;
  const render=(q:Question,i:number)=><TakingCard key={q.id} question={q} number={i+1} answer={answers[q.id]} flagged={flaggedIds.has(q.id)}
    tooLong={answerTooLong(answers[q.id])} readOnly={readOnly} fontSize={fontSize} audioCount={audioPlays?.[q.id]}
    onAnswer={onAnswer} onTrueFalse={onTrueFalse} onFlag={onFlag} onAudio={props.onAudio?onAudio:undefined}/>;
  return <div className="zx-taking-sheet space-y-4 min-w-0">
    {mode==='all'?questions.map(render):questions[index]&&<>
      {render(questions[index],index)}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
        <button type="button" disabled={index===0} onClick={()=>onNavigate(Math.max(0,index-1))} className="inline-flex items-center gap-1 rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold disabled:opacity-40"><ChevronLeft size={16}/>Câu trước</button>
        <span className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700">Câu {index+1} / {questions.length}</span>
        <button type="button" disabled={index>=questions.length-1} onClick={()=>onNavigate(Math.min(questions.length-1,index+1))} className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">Câu tiếp theo<ChevronRight size={16}/></button>
      </div>
    </>}
  </div>;
}
