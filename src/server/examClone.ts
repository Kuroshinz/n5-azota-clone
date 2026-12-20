import {randomUUID} from 'node:crypto';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '@/types/exam';

/** A new private paper is not a continuation of the original exam window.
 * Keep all questions/keys and explicit grading/access policies, but never
 * inherit row identity, submissions or the old schedule. PIN digest is
 * transferred by the service under the original revision precondition. */
export function privateExamClone(original:Exam,authorId:string,title:string):Exam {
  const {startTime:_start,endTime:_end,...settings}=original.settings??DEFAULT_EXAM_SETTINGS;
  const questions=JSON.parse(JSON.stringify(original.questions));
  return {id:'exam-'+randomUUID(),title,authorId,durationMinutes:original.durationMinutes,
    totalQuestions:questions.length,questions,settings,isPublic:false,
    createdAt:new Date().toISOString(),submissionCount:0};
}
