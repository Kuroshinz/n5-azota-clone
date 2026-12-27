type LifecycleAction='cancel_assignment'|'revoke_student'|'grant_makeup'|'extend_attempt';
export const isLifecycleAction=(action:unknown):action is LifecycleAction=>typeof action==='string'&&['cancel_assignment','revoke_student','grant_makeup','extend_attempt'].includes(action);
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const instant=(value:unknown):boolean=>typeof value==='string'&&Number.isFinite(Date.parse(value));

/** An HTTP success from another operation cannot confirm a lifecycle mutation. */
export function matchesLifecycleReceipt(value:unknown,expected:Record<string,unknown>):boolean {
  if(!record(value)||value.success!==true||!record(value.receipt)||!isLifecycleAction(expected.action))return false;
  const r=value.receipt;
  if(r.actorId!==expected.actorId||r.action!==expected.action||r.assignmentId!==expected.assignmentId)return false;
  switch(expected.action){
    case 'cancel_assignment':return true;
    case 'revoke_student':return r.studentId===expected.studentId&&instant(value.revokedAt);
    case 'grant_makeup':return r.studentId===expected.studentId&&r.minutes===expected.minutes&&instant(value.closesAt);
    case 'extend_attempt':return r.attemptId===expected.attemptId&&r.minutes===expected.minutes&&instant(value.deadline);
  }
}
