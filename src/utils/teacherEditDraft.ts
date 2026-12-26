import {DEFAULT_EXAM_SETTINGS,type Exam,type ExamSettings,type Question} from '@/types/exam';
import {examSettingsError} from '@/utils/examSettings';
import {safeDraftSettings,validDraftQuestions} from '@/utils/teacherCreateDraft';

export type TeacherEditDraft={actorId:string;examId:string;revision:string;title:string;durationMinutes:number;isPublic:boolean;
  questions:Question[];settings:ExamSettings;pinReviewNeeded:boolean};
export const teacherEditDraftKey=(actor:string,id:string)=>'zenox:teacher-edit:1:'+encodeURIComponent(actor)+':'+encodeURIComponent(id);
export const pinChangePending=(settings:ExamSettings&{removePin?:boolean},original:ExamSettings|undefined)=>
  settings.removePin===true||Boolean(settings.password&&settings.password!=='••••••••'&&settings.password!==original?.password);

export function draftFromSavedExam(actorId:string,exam:Exam):TeacherEditDraft {
  return {actorId,examId:exam.id,revision:exam.editRevision!,title:exam.title,durationMinutes:exam.durationMinutes,isPublic:exam.isPublic!==false,
    questions:exam.questions,settings:safeDraftSettings(exam.settings??DEFAULT_EXAM_SETTINGS),pinReviewNeeded:false};
}
export function serializeTeacherEditDraft(d:TeacherEditDraft):string {
  return JSON.stringify({...d,settings:safeDraftSettings(d.settings)});
}
export function readTeacherEditDraft(raw:string,actor:string,id:string):TeacherEditDraft|null {
  try{
    const v=JSON.parse(raw);
    if(!v||v.actorId!==actor||v.examId!==id||typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision)||
      typeof v.title!=='string'||!Number.isFinite(v.durationMinutes)||typeof v.isPublic!=='boolean'||typeof v.pinReviewNeeded!=='boolean'||
      !validDraftQuestions(v.questions)||!v.settings||v.settings.password!==undefined||v.settings.pinDigest!==undefined||v.settings.removePin!==undefined||
      examSettingsError(v.settings)||typeof v.settings.shuffleQuestions!=='boolean'||typeof v.settings.shuffleOptions!=='boolean'||
      typeof v.settings.enableProctoring!=='boolean'||typeof v.settings.maxViolations!=='number'||typeof v.settings.showResultAfterSubmit!=='string')return null;
    return {actorId:actor,examId:id,revision:v.revision,title:v.title,durationMinutes:v.durationMinutes,isPublic:v.isPublic,
      questions:v.questions,settings:safeDraftSettings(v.settings),pinReviewNeeded:v.pinReviewNeeded};
  }catch{return null;}
}
