import type {Exam} from '../types/exam';
import {examScheduleError} from './examSettings';

type PaperResponse={success:true;exam:Exam;serverNow:number;examVersion?:string;locked?:boolean;scheduleBlocked?:'EXAM_NOT_STARTED'|'EXAM_ENDED';isAuthor?:boolean};
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

/** All stored answers are keyed by positive, safe, unique question IDs. The
 * same boundary applies before opening a new lease; do not repair old IDs or
 * regrade historical submissions. Large historic papers retain their IDs. */
export function validAttemptQuestionIds(questions:unknown):boolean {
  if(!Array.isArray(questions)||!questions.length)return false;
  const seen=new Set<number>();
  for(const question of questions){
    if(!record(question)||typeof question.id!=='number'||!Number.isSafeInteger(question.id)||question.id<=0||seen.has(question.id))return false;
    seen.add(question.id);
  }
  return true;
}

/** A clock refresh may be locked/closed or contain a newer version. It can
 * advance time only for the same requested paper, not replace the active sheet. */
export function matchesPaperClock(value:unknown,examId:string):value is Pick<PaperResponse,'success'|'exam'|'serverNow'> {
  return record(value)&&value.success===true&&record(value.exam)&&value.exam.id===examId&&
    typeof value.serverNow==='number'&&Number.isSafeInteger(value.serverNow)&&value.serverNow>0;
}

export function matchesPaperRead(value:unknown,examId:string):value is PaperResponse {
  if(!matchesPaperClock(value,examId))return false;
  const paper=value as PaperResponse;
  if(typeof paper.exam.title!=='string'||!Number.isInteger(paper.exam.durationMinutes)||
    paper.exam.durationMinutes<1||paper.exam.durationMinutes>300||!Array.isArray(paper.exam.questions))return false;
  if(paper.locked!==undefined&&typeof paper.locked!=='boolean')return false;
  if(paper.scheduleBlocked!==undefined&&paper.scheduleBlocked!=='EXAM_NOT_STARTED'&&paper.scheduleBlocked!=='EXAM_ENDED'&&paper.scheduleBlocked!==null)return false;
  if(paper.locked||paper.scheduleBlocked)return paper.exam.questions.length===0;
  return typeof paper.examVersion==='string'&&/^[a-f0-9]{64}$/.test(paper.examVersion)&&validAttemptQuestionIds(paper.exam.questions);
}

/** The current absolute closure is enforced again at submission. A verified
 * same-paper schedule can tighten an active signed cutoff, never extend it.
 * Closed/locked learner metadata omits the grading version by design. */
export function deadlineAfterPaperRead(value:unknown,examId:string,version:string,deadline:number,leaseStart?:number) {
  if(!matchesPaperRead(value,examId)||value.scheduleBlocked==='EXAM_NOT_STARTED'||(value.examVersion!==undefined&&value.examVersion!==version)||examScheduleError(value.exam.settings))return deadline;
  const {startTime,endTime}=value.exam.settings??{};
  if(!endTime)return deadline;
  const end=Date.parse(endTime);
  // A retroactively moved opening/closing boundary may invalidate the lease
  // altogether. Do not auto-collect on a grant the server cannot accept.
  if(leaseStart!==undefined&&(end<leaseStart||(startTime&&Date.parse(startTime)>leaseStart)))return deadline;
  return Math.min(deadline,end);
}

/** Only a full verified version read may set or clear a warning. Closed,
 * locked, malformed and unavailable reads cannot establish grading identity. */
export function observedPaperVersion(value:unknown,examId:string,activeVersion:string):'same'|'changed'|null {
  if(!matchesPaperRead(value,examId)||value.locked||value.scheduleBlocked||typeof value.examVersion!=='string'||! /^[a-f0-9]{64}$/.test(activeVersion))return null;
  return value.examVersion===activeVersion?'same':'changed';
}
