'use client';
import {useState} from 'react';
import type {Exam,Question,StudentAnswerValue} from '@/types/exam';
import {mergeTrueFalseAnswer} from '@/utils/trueFalseAnswer';
import {QuestionCard} from './QuestionCard';
import {calculateScore} from '@/storage/examStorage';
import {representableScoreTotal} from '@/utils/scoreWeights';

type Item={question:Question;displayNumber:number};
/** Only data already published in the result is used here. No attempt lease,
 * API submission, public ranking entry or official grade is created. */
export function ReviewPractice({title,items,onBack}:{title:string;items:Item[];onBack:()=>void}){
  const [answers,setAnswers]=useState<Record<number,StudentAnswerValue>>({});
  const [checked,setChecked]=useState(false);
  const questions=items.map(item=>item.question);
  const summary=checked?calculateScore({questions} as Exam,answers):null;
  return <main className="mx-auto max-w-3xl space-y-4 px-3 py-5 sm:px-6">
    <header className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <button type="button" onClick={onBack} className="rounded-lg border px-3 py-2 text-sm font-semibold">Về kết quả chính thức</button>
      <h1 className="text-xl font-bold text-slate-900">Luyện lại câu sai</h1>
      <p className="break-words text-sm text-slate-600">{title} · {items.length} câu</p>
      <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900">Đây là luyện tập trên thẻ này, không nộp bài hoặc ghi điểm vào lịch sử.</p>
    </header>
    {items.map(item=><QuestionCard key={item.question.id} question={item.question} displayNumber={item.displayNumber}
      selectedOption={answers[item.question.id]} onSelectOption={(value:StudentAnswerValue)=>{if(!checked)setAnswers(last=>({...last,[item.question.id]:value}));}}
      onSelectTrueFalse={(key,value)=>{if(!checked)setAnswers(last=>({...last,[item.question.id]:mergeTrueFalseAnswer(last[item.question.id],key,value)}));}} showAnswer={checked} readOnly={checked}/>)}
    {summary&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">Kết quả luyện tập: {summary.correctCount}/{items.length} câu đúng{representableScoreTotal(questions)?' · '+summary.score+'/'+summary.totalScore+' điểm':''}. Điểm chính thức không thay đổi.</div>}
    <div className="flex flex-wrap gap-2">
      {!checked?<button type="button" onClick={()=>{setChecked(true);}} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Kiểm tra câu trả lời</button>:
      <button type="button" onClick={()=>{setAnswers({});setChecked(false);window.scrollTo({top:0});}} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Luyện tập lại</button>}
      <button type="button" onClick={onBack} className="rounded-xl border px-4 py-3 text-sm font-semibold">Về kết quả chính thức</button>
    </div>
  </main>;
}
