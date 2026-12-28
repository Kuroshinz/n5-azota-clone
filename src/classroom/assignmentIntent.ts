import {validAttemptLimit,attemptLimitOrDefault,type AttemptLimit} from './attemptPolicy';
import {validClassroomDuration} from './assignmentContract';
import {examScheduleError} from '../utils/examSettings';
export type AssignmentIntent={actorId:string;requestId:string;classId:string;examId:string;opensAt:string;closesAt:string;sourceRevision?:string;rosterRevision?:string;attemptLimit?:AttemptLimit;durationMinutes?:number};
export const validAssignmentRevision=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export const assignmentIntentKey=(actorId:string)=>'zenox:classroom-assignment-intent:1:'+actorId;
export function readAssignmentIntent(raw:string,actorId:string):AssignmentIntent|null {
  try{
    const value=JSON.parse(raw);
    if(!value||value.actorId!==actorId||typeof value.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.requestId)||
      typeof value.classId!=='string'||!value.classId||value.classId.length>128||typeof value.examId!=='string'||!value.examId||value.examId.length>128||
      typeof value.opensAt!=='string'||!value.opensAt||typeof value.closesAt!=='string'||!value.closesAt||
      examScheduleError({startTime:value.opensAt,endTime:value.closesAt})||
      (value.attemptLimit!==undefined&&!validAttemptLimit(value.attemptLimit))||
      (value.durationMinutes!==undefined&&!validClassroomDuration(value.durationMinutes))||
      ((value.sourceRevision!==undefined||value.rosterRevision!==undefined)&&(!validAssignmentRevision(value.sourceRevision)||!validAssignmentRevision(value.rosterRevision))))return null;
    return {actorId,requestId:value.requestId,classId:value.classId,examId:value.examId,opensAt:value.opensAt,closesAt:value.closesAt,...value.sourceRevision!==undefined?{sourceRevision:value.sourceRevision,rosterRevision:value.rosterRevision}:{},...value.attemptLimit!==undefined?{attemptLimit:value.attemptLimit}:{},...value.durationMinutes!==undefined?{durationMinutes:value.durationMinutes}:{}};
  }catch{return null;}
}
// These are explicit refusals before insertion, not ambiguous network/DB failure.
export function definiteAssignmentRefusal(code:unknown){
  return ['INVALID_ASSIGNMENT_REQUEST','ASSIGNMENT_SOURCE_CHANGED','ASSIGNMENT_ROSTER_CHANGED','ASSIGNMENT_CONFIRMATION_REQUIRED','EMPTY_ASSIGNMENT_ROSTER','INVALID_EXAM','INVALID_CLASSROOM_SETTINGS',
    'CLASSROOM_PROCTORING_UNSUPPORTED','CLASSROOM_SHUFFLE_UNSUPPORTED','CLASSROOM_AUDIO_UNSUPPORTED','CLASSROOM_QUESTION_LIMIT'].includes(String(code));
}

/** A success for a different request cannot authorize dropping this intent.
 * The owner-scoped ID is independently derived with the same v1 namespace
 * as the immutable server row. The server validates the stored time bounds. */
export async function matchesAssignmentReceipt(value:unknown,expected:AssignmentIntent) {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const reply=value as Record<string,unknown>;
  if(reply.success!==true||typeof reply.id!=='string'||!reply.receipt||typeof reply.receipt!=='object'||Array.isArray(reply.receipt))return false;
  const receipt=reply.receipt as Record<string,unknown>;
  if(receipt.attemptLimit!==undefined&&!validAttemptLimit(receipt.attemptLimit))return false;
  if(attemptLimitOrDefault(receipt.attemptLimit)!==attemptLimitOrDefault(expected.attemptLimit))return false;
  if(receipt.durationMinutes!==expected.durationMinutes)return false;
  if(receipt.actorId!==expected.actorId||receipt.requestId!==expected.requestId.toLowerCase()||receipt.classId!==expected.classId||receipt.examId!==expected.examId||
    typeof receipt.opensAt!=='string'||typeof receipt.closesAt!=='string'||Date.parse(receipt.opensAt)!==Date.parse(expected.opensAt)||Date.parse(receipt.closesAt)!==Date.parse(expected.closesAt))return false;
  const bytes=new TextEncoder().encode(JSON.stringify(['classroom-assignment-v1',expected.actorId,expected.requestId.toLowerCase()]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const id='assignment-'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  return reply.id===id;
}
