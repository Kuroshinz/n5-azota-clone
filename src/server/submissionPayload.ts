import {answerTextTooLong,MAX_ANSWER_COUNT} from '../utils/answerLimits';
import type {Question,StudentAnswerValue} from '../types/exam';
export const validAttemptId=(value:unknown):value is string=>
  typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const validAnswerMap=(value:unknown,limit=true):value is Record<number,StudentAnswerValue>=>{
  if(!isObject(value)||(limit&&Object.keys(value).length>MAX_ANSWER_COUNT))return false;
  return Object.entries(value).every(([key,answer])=>{
    const id=Number(key);
    if(!Number.isSafeInteger(id)||id<=0||String(id)!==key)return false;
    if(typeof answer==='string')return !limit||!answerTextTooLong(answer);
    return isObject(answer)&&Object.entries(answer).every(([k,v])=>['a','b','c','d'].includes(k)&&typeof v==='boolean');
  });
};
/** Validate the answer IDs and value types against the exact paper being graded.
 * Blank/partial submissions remain legitimate; normalized choice keys match grading.
 * Historical analytics may opt out of current submission size limits, without regrading. */
export function answersFitQuestions(questions:Question[],answers:Record<number,StudentAnswerValue>,limit=true):boolean {
  if(!validAnswerMap(answers,limit))return false;
  const byId=new Map(questions.map(q=>[q.id,q]));
  if(byId.size!==questions.length)return false;
  return Object.entries(answers).every(([key,value])=>{
    const q=byId.get(Number(key));
    if(!q)return false;
    if(typeof value==='string'&&!value.trim())return true;
    switch(q.type||'multiple_choice'){
      case 'multiple_choice':
        return typeof value==='string'&&Array.isArray(q.options)&&q.options.some(option=>option.key===value.trim().toUpperCase());
      case 'short_answer':
        return typeof value==='string';
      case 'true_false':
        return isObject(value)&&Object.keys(value).every(part=>q.subItems?.some(item=>item.key===part));
      default:return false;
    }
  });
}
export class InvalidAnswersForExam extends Error {
  constructor(){super('Câu trả lời không khớp với đề thi. Bài chưa được nộp; hãy giữ bản nháp và tải lại để kiểm tra.');}
}
export {validGuestLabel} from '../utils/guestIdentity';

/** Do not infer a blank answer sheet from unreadable historic data. No writes or regrading. */
export function readStoredAnswers(raw:string):{answers:Record<number,StudentAnswerValue>;answersUnavailable?:boolean}{
  try{const answers:unknown=JSON.parse(raw);if(validAnswerMap(answers,false))return {answers};}catch{}
  return {answers:{},answersUnavailable:true};
}
