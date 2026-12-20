import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ExamSettings } from '../types/exam';

const fallback = randomBytes(32);
export const SUBMIT_GRACE_MS = 15_000;
export type ScheduleCode = 'EXAM_NOT_STARTED' | 'EXAM_ENDED' | 'EXAM_ATTEMPT_EXPIRED' | 'EXAM_ATTEMPT_INVALID';
const messages: Record<ScheduleCode,string> = {
  EXAM_NOT_STARTED:'Chưa đến giờ mở đề thi.',
  EXAM_ENDED:'Đã hết hạn nộp bài. Hãy tải bản nháp và liên hệ giáo viên.',
  EXAM_ATTEMPT_EXPIRED:'Đã hết thời gian làm bài. Hãy tải bản nháp và liên hệ giáo viên.',
  EXAM_ATTEMPT_INVALID:'Không xác nhận được lượt làm bài. Hãy giữ bản nháp và liên hệ giáo viên.',
};
export class ExamScheduleConflict extends Error {
  constructor(public readonly code:ScheduleCode) { super(messages[code]); }
}
function boundary(value?:string) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
}
export function scheduleBlock(settings:ExamSettings|undefined,now:number): 'EXAM_NOT_STARTED'|'EXAM_ENDED'|null {
  const start=boundary(settings?.startTime),end=boundary(settings?.endTime);
  if(start!==undefined && now<start)return 'EXAM_NOT_STARTED';
  if(end!==undefined && now>end)return 'EXAM_ENDED';
  return null;
}
// Older clients omit this field. New clients declare the account/guest identity
// they used for their draft so a stale browser session cannot silently rebind it.
export function expectedAttemptIdentityMatches(expected: unknown, verified: string | null): boolean {
  return expected === undefined || expected === verified;
}
export const attemptIdentityChanged = 'Phiên đăng nhập đã thay đổi. Hãy dùng lại đúng tài khoản hoặc chế độ khách ban đầu; bản nháp vẫn được giữ.';

export type AttemptBinding = {examId:string;attemptId:string;userId:string|null;examVersion:string};
function sign(binding:AttemptBinding,started:number,deadline:number) {
  const secret=process.env.EXAM_PIN_SECRET||process.env.DATABASE_URL||process.env.JWT_SECRET;
  if(!secret && process.env.NODE_ENV==='production')throw new Error('Missing exam security configuration');
  return createHmac('sha256',secret||fallback).update(JSON.stringify(['zenox-attempt-v1',binding.examId,binding.attemptId,binding.userId,binding.examVersion,started,deadline])).digest('hex');
}
export function issueAttempt(binding:AttemptBinding,settings:ExamSettings|undefined,durationMinutes:number,now=Date.now()) {
  const blocked=scheduleBlock(settings,now);
  if(blocked) throw new ExamScheduleConflict(blocked);
  if(!Number.isFinite(durationMinutes)||durationMinutes<1||durationMinutes>300)throw new ExamScheduleConflict('EXAM_ATTEMPT_INVALID');
  const deadline=Math.min(now+durationMinutes*60_000,boundary(settings?.endTime)??Infinity);
  return {attemptToken:now+'.'+deadline+'.'+sign(binding,now,deadline),deadline,serverNow:now};
}
export function submissionIdForAttempt(examId:string,userId:string|null,attemptId:string) {
  return 'sub-'+createHash('sha256').update(JSON.stringify([examId,userId,attemptId])).digest('hex');
}

export function readAttemptToken(token:unknown,binding:AttemptBinding) {
  if(typeof token!=='string'||!/^\d{13}\.\d{13}\.[a-f0-9]{64}$/.test(token))return null;
  const [s,d,proof]=token.split('.');
  const started=Number(s),deadline=Number(d);
  if(deadline<started||deadline-started>300*60_000)return null;
  const expected=sign(binding,started,deadline);
  return timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(expected,'hex'))?{started,deadline}:null;
}

// Called on the locked row, after the idempotency lookup. Use the time the
// server received the request, not a client timestamp or DB lock wait time.
export function checkSubmissionWindow(settings:ExamSettings|undefined,now:number,binding:AttemptBinding|undefined,token:unknown) {
  const blocked=scheduleBlock(settings,now);
  if(blocked==='EXAM_NOT_STARTED')throw new ExamScheduleConflict(blocked);
  if(token===undefined){
    if(blocked)throw new ExamScheduleConflict(blocked);
    return; // older clients still observe the absolute schedule
  }
  const lease=binding?readAttemptToken(token,binding):null;
  if(!lease||lease.started>now)throw new ExamScheduleConflict('EXAM_ATTEMPT_INVALID');
  const start=boundary(settings?.startTime),end=boundary(settings?.endTime);
  const cutoff=Math.min(lease.deadline,end??Infinity);
  if(now>cutoff+SUBMIT_GRACE_MS)throw new ExamScheduleConflict(blocked==='EXAM_ENDED'?blocked:'EXAM_ATTEMPT_EXPIRED');
  if((start!==undefined&&lease.started<start)||(end!==undefined&&lease.started>end))throw new ExamScheduleConflict('EXAM_ATTEMPT_INVALID');
}
