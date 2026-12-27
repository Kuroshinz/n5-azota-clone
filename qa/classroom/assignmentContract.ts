import {CLASSROOM_MAX_ANSWERS,classroomAnswerTooLong} from './answerLimits';
import type {Question,ExamSettings} from '../../src/types/exam';
import {examScheduleError} from '../../src/utils/examSettings';

export type ClassroomContractError='INVALID_CLASSROOM_SETTINGS'|'CLASSROOM_PROCTORING_UNSUPPORTED'|'CLASSROOM_SHUFFLE_UNSUPPORTED'|'CLASSROOM_AUDIO_UNSUPPORTED'|'CLASSROOM_QUESTION_LIMIT';
type Result={ok:true;policy:ExamSettings['showResultAfterSubmit']}|{ok:false;code:ClassroomContractError};
const knownSettings=new Set(['password','pinDigest','startTime','endTime','shuffleQuestions','shuffleOptions','enableProctoring','maxViolations','showResultAfterSubmit']);
const invalid=():Result=>({ok:false,code:'INVALID_CLASSROOM_SETTINGS'});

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
  if(s.shuffleQuestions||s.shuffleOptions)return {ok:false,code:'CLASSROOM_SHUFFLE_UNSUPPORTED'};
  if(questions.some(q=>(q.audioUrl!==undefined&&q.audioUrl!=='')||
      (q.audioPlayLimit!==undefined&&q.audioPlayLimit!==0)))return {ok:false,code:'CLASSROOM_AUDIO_UNSUPPORTED'};
  // Match the existing assignment schema and submit request boundary.
  if(!Number.isInteger(duration)||duration<1||duration>300||questions.length>CLASSROOM_MAX_ANSWERS||
    questions.some(q=>q.id>999999999||(q.type==='short_answer'&&q.acceptedAnswers?.some(classroomAnswerTooLong))))
    return {ok:false,code:'CLASSROOM_QUESTION_LIMIT'};
  return {ok:true,policy};
}
