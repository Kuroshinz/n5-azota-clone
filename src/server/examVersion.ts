import { createHmac, randomBytes } from 'node:crypto';
import type { Exam } from '../types/exam';

const fallback = randomBytes(32);
export const examEditBlocked = 'Đề đã có bài nộp. Nhân bản đề để thay đổi câu hỏi mà không ảnh hưởng kết quả cũ.';
export class ExamEditConflict extends Error {
  constructor(message = 'Đề đã được cập nhật ở phiên khác. Hãy tải lại trước khi lưu.') { super(message); }
}
export class ExamVersionChanged extends Error {
  constructor() { super('Phiên bản đề đã thay đổi. Bài làm chưa được nộp; hãy giữ bản nháp và liên hệ giáo viên.'); }
}

// The answer key is part of the revision. An unkeyed hash would let a student
// guess low-entropy answers offline. Use a domain-separated HMAC with existing
// server configuration, without creating or rotating production secrets.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).filter(([,v]) => v !== undefined).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => [k, canonical(v)])
  );
  return value;
}
export function examVersion(exam: Pick<Exam,'id'|'questions'>) {
  const secret = process.env.EXAM_PIN_SECRET || process.env.DATABASE_URL || process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') throw new Error('Missing exam security configuration');
  return createHmac('sha256',secret || fallback)
    .update(JSON.stringify(['zenox-exam-questions-v1',exam.id,canonical(exam.questions)]))
    .digest('hex');
}

// A separate edit precondition covers metadata, access policy and PIN changes,
// without invalidating students' grading version for harmless metadata edits.
export function rowEditRevision(row: {
  id:string; title:string; durationMinutes:number; totalQuestions:number;
  authorId?:string|null; isPublic?:boolean; createdAt:Date|string;
  questionsJson:string; settingsJson:string|null;
}) {
  const secret=process.env.EXAM_PIN_SECRET||process.env.DATABASE_URL||process.env.JWT_SECRET;
  if(!secret&&process.env.NODE_ENV==='production')throw new Error('Missing exam security configuration');
  return createHmac('sha256',secret||fallback).update(JSON.stringify(canonical([
    'zenox-exam-edit-v1',row.id,row.title,row.durationMinutes,row.totalQuestions,row.authorId??null,row.isPublic!==false,
    new Date(row.createdAt).toISOString(),JSON.parse(row.questionsJson),JSON.parse(row.settingsJson||'{}'),
  ]))).digest('hex');
}

export function validEditRevision(value:unknown): value is string {
  return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
}
export function checkEditRevision(value:unknown,current:Exam|null) {
  if(value!==undefined&&(!current||value!==current.editRevision))throw new ExamEditConflict();
}
