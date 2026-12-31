import { DEFAULT_EXAM_SETTINGS, type Exam, type ExamSettings, type Question } from '@/types/exam';

// Stored JSON may contain additional import fields. Never pass through objects
// from storage to a learner, even if the TypeScript type only declares safe keys.
function text(value:unknown):string {
  if(typeof value!=='string')throw new Error('Invalid stored question text');
  return value;
}
function optionalText(value:unknown):string|undefined {
  return typeof value==='string'?value:undefined;
}
function optionalNumber(value:unknown):number|undefined {
  return typeof value==='number'?value:undefined;
}

export function studentQuestion(question:Question,review=false,compact=false):Question {
  const content=text(question.content);
  if(typeof question.id!=='number'||typeof question.score!=='number')throw new Error('Invalid stored question number');
  const sanitized:Question={
    id:question.id,type:typeof question.type==='string'?question.type:undefined,
    rawText:compact?'':content,content,score:question.score,
    options:(question.options||[]).map(option=>({key:text(option.key) as typeof option.key,content:text(option.content)})),
    audioUrl:optionalText(question.audioUrl),audioPlayLimit:optionalNumber(question.audioPlayLimit),
  };
  if(Array.isArray(question.subItems)){
    sanitized.subItems=question.subItems.map(item=>({
      key:text(item.key) as typeof item.key,content:text(item.content),
      ...(review&&typeof item.correctAnswer==='boolean'?{correctAnswer:item.correctAnswer}:{}),
    }));
  }
  if(review){
    sanitized.correctAnswer=typeof question.correctAnswer==='string'?question.correctAnswer:undefined;
    sanitized.explanation=optionalText(question.explanation);
    if(Array.isArray(question.acceptedAnswers))sanitized.acceptedAnswers=question.acceptedAnswers.filter(answer=>typeof answer==='string');
  }
  return sanitized;
}

/** Public read contract: known primitives only, no PIN/digest, owner relation,
 * edit revision, arbitrary imported settings or raw question text. */
export function studentExamSettings(settings:ExamSettings|undefined):ExamSettings {
  const s=settings??DEFAULT_EXAM_SETTINGS;
  // A malformed persisted value must not silently relax the proctoring policy.
  for(const flag of ['shuffleQuestions','shuffleOptions','enableProctoring'] as const){
    if(s[flag]!==undefined&&typeof s[flag]!=='boolean')throw new Error('Invalid stored exam setting');
  }
  if(s.maxViolations!==undefined&&typeof s.maxViolations!=='number')throw new Error('Invalid stored exam setting');
  return {
    shuffleQuestions:s.shuffleQuestions??DEFAULT_EXAM_SETTINGS.shuffleQuestions,
    shuffleOptions:s.shuffleOptions??DEFAULT_EXAM_SETTINGS.shuffleOptions,
    enableProctoring:s.enableProctoring??DEFAULT_EXAM_SETTINGS.enableProctoring,
    maxViolations:s.maxViolations??DEFAULT_EXAM_SETTINGS.maxViolations,
    showResultAfterSubmit:s.showResultAfterSubmit===undefined?DEFAULT_EXAM_SETTINGS.showResultAfterSubmit:
      s.showResultAfterSubmit==='score_only'||s.showResultAfterSubmit==='score_and_answers'?s.showResultAfterSubmit:'hidden',
    startTime:optionalText(s.startTime),endTime:optionalText(s.endTime),
    ...(s.password?{password:'••••••••'}:{}),
  };
}

export function studentPaper(exam:Exam,includeQuestions:boolean,compact=false) {
  const base={
    id:exam.id,title:exam.title,durationMinutes:exam.durationMinutes,totalQuestions:exam.totalQuestions,
    settings:studentExamSettings(exam.settings),
    questions:includeQuestions?exam.questions.map(q=>studentQuestion(q,false,compact)):[],
  };
  return includeQuestions?{...base,createdAt:exam.createdAt,isPublic:exam.isPublic,submissionCount:exam.submissionCount}:base;
}
