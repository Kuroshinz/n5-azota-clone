'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {Clock,ArrowLeft,LayoutGrid,X,Flag} from 'lucide-react';
import type {Question,StudentAnswerValue,SubQuestionItem} from '@/types/exam';
import {isComplete} from '@/utils/answerProgress';
import {classroomAnswerTooLong} from '@/classroom/answerLimits';
import {QuestionNavGrid} from './QuestionNavGrid';
import {ExamQuestionSheet,ExamViewControls,type ExamFontSize,type ExamViewMode} from './ExamQuestionSheet';

type ViewState={mode:ExamViewMode;fontSize:ExamFontSize;index:number;flags:number[]};
function readView(key:string,questions:Question[]):ViewState {
  const initial:ViewState={mode:'all',fontSize:'normal',index:0,flags:[]};
  try {
    const value=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!value)return initial;
    const ids=new Set(questions.map(q=>q.id));
    return {mode:value.mode==='single'?'single':'all',fontSize:['normal','large','xlarge'].includes(value.fontSize)?value.fontSize:'normal',
      index:Number.isInteger(value.index)&&value.index>=0&&value.index<questions.length?value.index:0,
      flags:Array.isArray(value.flags)?[...new Set<number>(value.flags.filter((id:unknown)=>typeof id==='number'&&ids.has(id)))]:[]};
  }catch{return initial;}
}

export function ClassroomExamRoom({title,classTitle,remaining,questions,answers,viewKey,readOnly,submitAction,actions,onLeave,busy,notices,onAnswer,onTrueFalse}:{title:string;classTitle:string;remaining:number;questions:Question[];answers:Record<number,StudentAnswerValue>;viewKey:string;readOnly:boolean;submitAction:ReactNode;actions:ReactNode;onLeave:()=>void;busy:boolean;notices:ReactNode;onAnswer:(id:number,value:StudentAnswerValue|undefined)=>void;onTrueFalse:(id:number,key:SubQuestionItem['key'],value:boolean)=>void}){
  const [view,setView]=useState(()=>readView(viewKey,questions));
  const [mobileNav,setMobileNav]=useState(false);
  const flaggedIds=useMemo(()=>new Set(view.flags),[view.flags]);
  const unfinished=useMemo(()=>questions.filter(q=>!isComplete(q,answers[q.id])),[questions,answers]);
  const completed=questions.length-unfinished.length;
  useEffect(()=>{try{sessionStorage.setItem(viewKey,JSON.stringify(view));}catch{}},[viewKey,view]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setMobileNav(false);return;}
      const tag=(document.activeElement as HTMLElement|null)?.tagName;
      if(view.mode!=='single'||['INPUT','TEXTAREA','SELECT'].includes(tag||'')||e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setView(v=>({...v,index:Math.max(0,Math.min(questions.length-1,v.index+(e.key==='ArrowLeft'?-1:1)))}));}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[view.mode,questions.length]);
  function jump(id:number){
    const index=questions.findIndex(q=>q.id===id);
    if(index<0)return;
    setView(v=>({...v,index}));setMobileNav(false);
    if(view.mode==='all')requestAnimationFrame(()=>document.getElementById('question-'+id)?.scrollIntoView({block:'center',behavior:'smooth'}));
  }
  function toggleFlag(id:number){
    if(readOnly)return;
    setView(v=>({...v,flags:v.flags.includes(id)?v.flags.filter(k=>k!==id):[...v.flags,id]}));
  }
  return <div className="zx-class-room zx-shared-exam-room" data-zenox-taking-exam="true">
    <header className="zx-room-header">
      <button type="button" className="zx-room-back" aria-label="Về danh sách" onClick={onLeave} disabled={busy}><ArrowLeft size={19} aria-hidden="true"/><span>Về danh sách</span></button>
      <div className="zx-room-heading"><h1>{title}</h1><p>{classTitle} · Bài giao</p></div>
      <button type="button" className="zx-room-mobile-trigger" aria-label="Mở danh sách câu hỏi" aria-expanded={mobileNav} onClick={()=>setMobileNav(v=>!v)}><LayoutGrid size={18}/></button>
      <div className="zx-room-clock" role="timer" aria-label="Thời gian còn lại" data-urgent={remaining<=60}><Clock size={17} aria-hidden="true"/><strong>{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</strong></div>
      <div className="zx-room-submit">{submitAction}</div>
    </header>
    <div className="zx-room-progressbar">
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">Tiến độ: <strong className="text-indigo-700">{completed}/{questions.length} câu</strong>{flaggedIds.size>0&&<span className="inline-flex items-center gap-1 text-amber-800"><Flag size={13}/>{flaggedIds.size}</span>}</div>
      <ExamViewControls mode={view.mode} fontSize={view.fontSize} onMode={mode=>setView(v=>({...v,mode}))} onSize={fontSize=>setView(v=>({...v,fontSize}))}/>
      <progress aria-label="Số câu đã hoàn thành" value={completed} max={Math.max(questions.length,1)}/>
    </div>
    <main className="zx-room-layout">
      <div className="zx-room-notices">{notices}
        <div className="zx-room-aux"><strong>Hoàn thành {completed}/{questions.length} câu</strong>{unfinished.length>0&&<button type="button" className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800" onClick={()=>jump((unfinished.find(q=>questions.indexOf(q)>view.index)||unfinished[0]).id)}>Câu chưa xong ({unfinished.length})</button>}{flaggedIds.size>0&&<button type="button" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900" onClick={()=>{const q=questions.slice(view.index+1).find(q=>flaggedIds.has(q.id))||questions.find(q=>flaggedIds.has(q.id));if(q)jump(q.id);}}>Câu gắn cờ ({flaggedIds.size})</button>}{actions}</div>
      </div>
      <aside className="zx-room-side" data-open={mobileNav}>
        <div className="zx-room-drawer-head"><strong>Danh sách câu hỏi</strong><button type="button" aria-label="Đóng danh sách câu hỏi" onClick={()=>setMobileNav(false)}><X size={20}/></button></div>
        <nav aria-label="Điều hướng câu hỏi">
          <QuestionNavGrid questions={questions} answers={answers} flaggedQuestionIds={flaggedIds} activeQuestionId={view.mode==='single'?questions[view.index]?.id:undefined} onSelectQuestion={jump}/>
        </nav>
        <div className="rounded-xl border border-emerald-100 bg-white p-3 text-xs text-slate-600"><strong className="text-emerald-800">Bài giao Classroom</strong><p className="mt-1">Không giám sát chuyển tab. Bản nháp và giới hạn lượt làm vẫn được kiểm tra riêng.</p></div>
      </aside>
      {mobileNav&&<button className="zx-room-drawer-backdrop" type="button" aria-label="Đóng bảng câu hỏi" onClick={()=>setMobileNav(false)}/>}
      <section aria-label="Nội dung bài làm" className="zx-room-questions">
        <ExamQuestionSheet questions={questions} answers={answers} flaggedIds={flaggedIds} mode={view.mode} index={view.index}
          onNavigate={index=>setView(v=>({...v,index}))} fontSize={view.fontSize} readOnly={readOnly} answerTooLong={classroomAnswerTooLong}
          onAnswer={onAnswer} onTrueFalse={onTrueFalse} onFlag={toggleFlag}/>
      </section>
    </main>
  </div>;
}
