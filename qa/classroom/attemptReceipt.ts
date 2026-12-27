import {validAttemptQuestionIds} from '../../src/utils/examPaperRead';
type Binding={actorId:string;assignmentId:string;version?:string;attemptId?:string|null};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function bound(value:Record<string,unknown>,expected:Binding){
  return value.actorId===expected.actorId&&value.assignmentId===expected.assignmentId&&typeof value.version==='string'&&/^[a-f0-9]{64}$/.test(value.version)&&
    (expected.version===undefined||value.version===expected.version);
}
export function matchesClassroomStart(value:unknown,expected:Binding):boolean {
  if(!record(value)||!bound(value,expected)||!uuid(value.id)||(expected.attemptId&&expected.attemptId!==value.id)||
    typeof value.deadline!=='string'||!Number.isFinite(Date.parse(value.deadline))||
    typeof value.serverNow!=='number'||!Number.isSafeInteger(value.serverNow)||value.serverNow<=0||
    typeof value.submitted!=='boolean'||!Array.isArray(value.questions))return false;
  return value.submitted?value.questions.length===0:validAttemptQuestionIds(value.questions);
}
export function matchesClassroomSubmission(value:unknown,expected:Binding&{attemptId:string;version:string}):boolean {
  if(!record(value)||value.success!==true||typeof value.alreadySubmitted!=='boolean'||!record(value.receipt)||
    !bound(value.receipt,expected)||value.receipt.attemptId!==expected.attemptId||!record(value.result))return false;
  const {score,totalScore}=value.result;
  return score===null&&totalScore===null||typeof score==='number'&&typeof totalScore==='number'&&
    Number.isFinite(score)&&Number.isFinite(totalScore)&&score>=0&&totalScore>0&&score<=totalScore;
}
