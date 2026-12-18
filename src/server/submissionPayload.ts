import type {StudentAnswerValue} from '../types/exam';
export const validAttemptId=(value:unknown):value is string=>
  typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const validAnswerMap=(value:unknown,limit=true):value is Record<number,StudentAnswerValue>=>{
  if(!isObject(value)||(limit&&Object.keys(value).length>5000))return false;
  return Object.entries(value).every(([key,answer])=>{
    const id=Number(key);
    if(!Number.isSafeInteger(id)||id<=0||String(id)!==key)return false;
    if(typeof answer==='string')return !limit||answer.length<=16384;
    return isObject(answer)&&Object.entries(answer).every(([k,v])=>['a','b','c','d'].includes(k)&&typeof v==='boolean');
  });
};
export const validGuestLabel=(value:unknown)=>value===undefined||value===null||(typeof value==='string'&&value.length<=512);

/** Do not infer a blank answer sheet from unreadable historic data. No writes or regrading. */
export function readStoredAnswers(raw:string):{answers:Record<number,StudentAnswerValue>;answersUnavailable?:boolean}{
  try{const answers:unknown=JSON.parse(raw);if(validAnswerMap(answers,false))return {answers};}catch{}
  return {answers:{},answersUnavailable:true};
}
