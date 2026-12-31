export type AttemptLimit=number|null;
export const validAttemptLimit=(v:unknown):v is AttemptLimit=>v===null||(typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=100);
export function attemptLimitOrDefault(v:unknown):AttemptLimit{
  if(v===undefined)return 1;
  if(!validAttemptLimit(v))throw new Error('INVALID_ATTEMPT_LIMIT');
  return v;
}
export function hasAnotherAttempt(limit:AttemptLimit,current:number){return limit===null||current<limit;}

/** Existing persistent contract: null = practice, finite = scheduled assessment. */
export type ClassroomAssignmentKind='practice'|'exam';
export const classroomAssignmentKind=(limit:AttemptLimit|undefined):ClassroomAssignmentKind=>limit===null?'practice':'exam';
export const classroomAssignmentKindLabel=(limit:AttemptLimit|undefined)=>classroomAssignmentKind(limit)==='practice'?'Ôn tập':'Đề thi';
