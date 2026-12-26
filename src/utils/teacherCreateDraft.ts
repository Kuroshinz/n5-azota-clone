import {DEFAULT_EXAM_SETTINGS,type ExamSettings,type Question} from '@/types/exam';
import {examSettingsError} from '@/utils/examSettings';

/** Tab-local work in progress, not a publication or server-side version. PIN
 * text/digest and extraction files are deliberately not persisted. */
export type TeacherCreateDraft={
  actorId:string; title:string; rawText:string; durationMinutes:number;
  isPublic:boolean; inputMode:'upload'|'text'; settings:ExamSettings;
  pinOmitted:boolean; edited:{source:string;questions:Question[]}|null;
};
export const teacherCreateDraftKey=(actor:string)=>'zenox:teacher-create:1:'+actor;

export function safeDraftSettings(s:ExamSettings):ExamSettings{
  return {shuffleQuestions:s.shuffleQuestions,shuffleOptions:s.shuffleOptions,enableProctoring:s.enableProctoring,
    maxViolations:s.maxViolations,showResultAfterSubmit:s.showResultAfterSubmit,
    ...(s.startTime!==undefined?{startTime:s.startTime}:{}),...(s.endTime!==undefined?{endTime:s.endTime}:{})};
}
export function serializeTeacherCreateDraft(draft:TeacherCreateDraft):string{
  return JSON.stringify({...draft,settings:safeDraftSettings(draft.settings),
    pinOmitted:draft.pinOmitted||Boolean(draft.settings.password)});
}
export function hasTeacherCreateDraft(d:TeacherCreateDraft):boolean {
  return !!(d.title||d.rawText||d.edited||d.durationMinutes!==45||!d.isPublic||d.pinOmitted||d.settings.password||
    JSON.stringify(safeDraftSettings(d.settings))!==JSON.stringify(DEFAULT_EXAM_SETTINGS));
}
export function validDraftQuestions(value:unknown):value is Question[]{
  if(!Array.isArray(value))return false;
  const ids=new Set<number>();
  for(const q of value){
    if(!q||!Number.isSafeInteger(q.id)||q.id<1||ids.has(q.id)||typeof q.rawText!=='string'||
      typeof q.content!=='string'||!Number.isFinite(q.score)||!['multiple_choice','true_false','short_answer'].includes(q.type??'multiple_choice')||
      (q.explanation!==undefined&&typeof q.explanation!=='string')||
      (q.correctAnswer!==undefined&&!['A','B','C','D'].includes(q.correctAnswer))||
      (q.audioUrl!==undefined&&typeof q.audioUrl!=='string')||
      (q.audioPlayLimit!==undefined&&!Number.isFinite(q.audioPlayLimit))||
      !Array.isArray(q.options)||q.options.some((o:any)=>!o||!['A','B','C','D'].includes(o.key)||typeof o.content!=='string')||
      (q.subItems!==undefined&&(!Array.isArray(q.subItems)||q.subItems.some((o:any)=>!o||!['a','b','c','d'].includes(o.key)||typeof o.content!=='string'||(o.correctAnswer!==undefined&&typeof o.correctAnswer!=='boolean'))))||
      (q.acceptedAnswers!==undefined&&(!Array.isArray(q.acceptedAnswers)||q.acceptedAnswers.some((a:unknown)=>typeof a!=='string'))))return false;
    ids.add(q.id);
  }
  return true;
}
export function readTeacherCreateDraft(raw:string,actor:string):TeacherCreateDraft|null{
  try{
    const v=JSON.parse(raw);
    if(!v||v.actorId!==actor||typeof v.title!=='string'||typeof v.rawText!=='string'||!Number.isFinite(v.durationMinutes)||
      typeof v.isPublic!=='boolean'||!['upload','text'].includes(v.inputMode)||typeof v.pinOmitted!=='boolean'||
      !v.settings||v.settings.password!==undefined||v.settings.pinDigest!==undefined||v.settings.removePin!==undefined||
      examSettingsError(v.settings)||typeof v.settings.shuffleQuestions!=='boolean'||typeof v.settings.shuffleOptions!=='boolean'||
      typeof v.settings.enableProctoring!=='boolean'||typeof v.settings.maxViolations!=='number'||typeof v.settings.showResultAfterSubmit!=='string'||
      (v.edited!==null&&(!v.edited||typeof v.edited.source!=='string'||!validDraftQuestions(v.edited.questions))))return null;
    return {actorId:actor,title:v.title,rawText:v.rawText,durationMinutes:v.durationMinutes,isPublic:v.isPublic,
      inputMode:v.inputMode,settings:safeDraftSettings(v.settings),pinOmitted:v.pinOmitted,edited:v.edited};
  }catch{return null;}
}
