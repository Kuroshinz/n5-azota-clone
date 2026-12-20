import {examScheduleError} from '../../src/utils/examSettings';
export type AssignmentIntent={actorId:string;requestId:string;classId:string;examId:string;opensAt:string;closesAt:string};
export const assignmentIntentKey=(actorId:string)=>'zenox:qa-assignment-intent:1:'+actorId;
export function readAssignmentIntent(raw:string,actorId:string):AssignmentIntent|null {
  try{
    const value=JSON.parse(raw);
    if(!value||value.actorId!==actorId||typeof value.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.requestId)||
      typeof value.classId!=='string'||!value.classId||value.classId.length>128||typeof value.examId!=='string'||!value.examId||value.examId.length>128||
      typeof value.opensAt!=='string'||!value.opensAt||typeof value.closesAt!=='string'||!value.closesAt||
      examScheduleError({startTime:value.opensAt,endTime:value.closesAt}))return null;
    return {actorId,requestId:value.requestId,classId:value.classId,examId:value.examId,opensAt:value.opensAt,closesAt:value.closesAt};
  }catch{return null;}
}
// These are explicit refusals before insertion, not ambiguous network/DB failure.
export function definiteAssignmentRefusal(code:unknown){
  return ['INVALID_ASSIGNMENT_REQUEST','EMPTY_ASSIGNMENT_ROSTER','INVALID_EXAM','INVALID_CLASSROOM_SETTINGS',
    'CLASSROOM_PROCTORING_UNSUPPORTED','CLASSROOM_SHUFFLE_UNSUPPORTED','CLASSROOM_AUDIO_UNSUPPORTED','CLASSROOM_QUESTION_LIMIT'].includes(String(code));
}
