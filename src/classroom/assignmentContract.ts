import {CLASSROOM_MAX_ANSWERS,classroomAnswerTooLong} from './answerLimits';
import type {Question,ExamSettings} from '../types/exam';
import {examScheduleError} from '../utils/examSettings';

export type ClassroomContractError='INVALID_CLASSROOM_SETTINGS'|'CLASSROOM_PROCTORING_UNSUPPORTED'|'CLASSROOM_AUDIO_UNSUPPORTED'|'CLASSROOM_QUESTION_LIMIT';
type Result={ok:true;policy:ExamSettings['showResultAfterSubmit'];shuffleQuestions:boolean;shuffleOptions:boolean}|{ok:false;code:ClassroomContractError};
const knownSettings=new Set(['password','pinDigest','startTime','endTime','shuffleQuestions','shuffleOptions','enableProctoring','maxViolations','showResultAfterSubmit']);
const invalid=():Result=>({ok:false,code:'INVALID_CLASSROOM_SETTINGS'});
export const classroomAssignmentErrors:Record<ClassroomContractError|'INVALID_EXAM',string>={
 INVALID_CLASSROOM_SETTINGS:'Cấu hình đề nguồn không hợp lệ hoặc có tùy chọn chưa hỗ trợ. Hãy kiểm tra cấu hình trước khi giao.',
 CLASSROOM_PROCTORING_UNSUPPORTED:'Bài giao lớp chưa hỗ trợ giám sát thi. Hãy chọn đề không bật giám sát.',
 CLASSROOM_AUDIO_UNSUPPORTED:'Bài giao lớp chưa hỗ trợ câu hỏi nghe audio. Hãy chọn đề không có audio.',
 CLASSROOM_QUESTION_LIMIT:'Bài giao lớp hỗ trợ tối đa 500 câu, 1–300 phút, mã câu tối đa 9 chữ số và đáp án ngắn tối đa 2.000 ký tự.',
 INVALID_EXAM:'Đề nguồn chưa hợp lệ. Hãy kiểm tra câu hỏi và đáp án.',
};
export const validClassroomDuration=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=300;

/** Only new assignments use this contract. Past immutable assignments stay untouched.
 * Roster and explicit assignment times replace public PIN and public opening schedule.
 * Never serialize raw settings, PIN digest, or source questions to workspace clients. */
export function classroomAssignmentContract(raw:string,questions:Question[],duration:number):Result {
  let s:Record<string,unknown>;
  try{
    const parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return invalid();
    s=parsed;
  }catch{return invalid();}
  if(Object.keys(s).some(k=>!knownSettings.has(k))||
    ['shuffleQuestions','shuffleOptions','enableProctoring'].some(k=>s[k]!==undefined&&typeof s[k]!=='boolean')||
    ['password','pinDigest'].some(k=>s[k]!==undefined&&typeof s[k]!=='string')||
    (s.maxViolations!==undefined&&(!Number.isInteger(s.maxViolations)||Number(s.maxViolations)<0))||
    examScheduleError(s))return invalid();
  const policy=s.showResultAfterSubmit===undefined?'score_and_answers':s.showResultAfterSubmit;
  if(policy!=='score_and_answers'&&policy!=='score_only'&&policy!=='hidden')return invalid();
  if(s.enableProctoring)return {ok:false,code:'CLASSROOM_PROCTORING_UNSUPPORTED'};
  if(questions.some(q=>(q.audioUrl!==undefined&&q.audioUrl!=='')||
      (q.audioPlayLimit!==undefined&&q.audioPlayLimit!==0)))return {ok:false,code:'CLASSROOM_AUDIO_UNSUPPORTED'};
  // Match the existing assignment schema and submit request boundary.
  if(!validClassroomDuration(duration)||questions.length>CLASSROOM_MAX_ANSWERS||
    questions.some(q=>q.id>999999999||(q.type==='short_answer'&&q.acceptedAnswers?.some(classroomAnswerTooLong))))
    return {ok:false,code:'CLASSROOM_QUESTION_LIMIT'};
  return {ok:true,policy,shuffleQuestions:s.shuffleQuestions===true,shuffleOptions:s.shuffleOptions===true};
}
