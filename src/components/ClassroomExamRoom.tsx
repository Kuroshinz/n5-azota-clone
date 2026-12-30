'use client';
import type {ReactNode} from 'react';
import {Clock,ClipboardList,ArrowLeft} from 'lucide-react';
import type {StudentAnswerValue} from '@/types/exam';

type RoomQuestion={id:number;type?:string;subItems?:{key:'a'|'b'|'c'|'d'}[]};
function questionProgress(q:RoomQuestion,value:StudentAnswerValue|undefined){
  if(q.type==='true_false'){
    const items=q.subItems||[];
    const count=items.filter(item=>typeof value==='object'&&value!==null&&typeof value[item.key]==='boolean').length;
    return count===0?'empty':count===items.length?'done':'partial';
  }
  return typeof value==='string'&&value.trim()?'done':'empty';
}
export function ClassroomExamRoom({title,classTitle,remaining,questions,answers,children,actions,onLeave,busy,notices}:{title:string;classTitle:string;remaining:number;questions:RoomQuestion[];answers:Record<number,StudentAnswerValue>;children:ReactNode;actions:ReactNode;onLeave:()=>void;busy:boolean;notices:ReactNode}){
  const progress=questions.map(q=>questionProgress(q,answers[q.id]));
  const completed=progress.filter(state=>state==='done').length;
  return <div className="zx-class-room" data-zenox-taking-exam="true">
    <header className="zx-room-header">
      <button type="button" className="zx-room-back" aria-label="Về danh sách" onClick={onLeave} disabled={busy}><ArrowLeft size={19} aria-hidden="true"/> <span>Về danh sách</span></button>
      <div className="zx-room-heading"><p>{classTitle}</p><h1>{title}</h1></div>
      <div className="zx-room-clock" data-urgent={remaining<=60}><Clock size={19} aria-hidden="true"/><div><span>Còn lại</span><strong aria-label="Thời gian còn lại">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</strong></div></div>
    </header>
    <main className="zx-room-layout">
      <div className="zx-room-notices">{notices}</div>
      <aside className="zx-room-side">
        <div className="zx-room-side-heading"><strong><ClipboardList size={17} aria-hidden="true"/> Phiếu trả lời</strong><span>{completed}/{questions.length} câu</span></div>
        <progress aria-label="Số câu đã hoàn thành" value={completed} max={Math.max(questions.length,1)}/>
        <nav aria-label="Điều hướng câu hỏi" className="zx-room-question-grid">
          {questions.map((q,i)=><button type="button" data-answer-state={progress[i]} aria-label={'Câu '+(i+1)+' · '+({done:'đã trả lời',partial:'chưa đủ ý',empty:'chưa trả lời'}[progress[i]])}
            key={q.id} onClick={()=>document.getElementById('zx-room-question-'+q.id)?.scrollIntoView({block:'start',behavior:'smooth'})}>{i+1}</button>)}
        </nav>
        <p className="text-xs text-slate-600">Màu xanh: đã trả lời · Vàng: chưa đủ ý · Trắng: chưa trả lời.</p>
        <div className="zx-room-actions">{actions}</div>
      </aside>
      <section aria-label="Nội dung bài làm" className="zx-room-questions">{children}</section>
    </main>
  </div>;
}
