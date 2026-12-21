import {requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import {createHmac,randomBytes} from 'node:crypto';
import {Prisma,type Submission} from '@prisma/client';
import {prisma} from './prisma';
import {isAdminOrOwner} from './authService';

const fallback=randomBytes(32);
export function submissionEditRevision(row:Submission):string {
  const secret=process.env.EXAM_PIN_SECRET||process.env.DATABASE_URL||process.env.JWT_SECRET;
  if(!secret&&process.env.NODE_ENV==='production')throw new Error('Missing submission security configuration');
  // Hash the stored payload bytes, even when historic JSON cannot be decoded.
  // A confirmation cannot survive a change to ownership, grades, or evidence.
  return createHmac('sha256',secret||fallback).update(JSON.stringify([
    'zenox-submission-delete-v1',row.id,row.examId,row.userId,row.studentName,row.studentPhone,
    String(row.score),String(row.totalScore),row.answersJson,row.proctoringReportJson,row.submittedAt
  ])).digest('hex');
}
export const validSubmissionRevision=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export class SubmissionDeletionConflict extends Error {
  constructor(public status:403|409,public code:string,message:string){super(message);}
}
export const submissionChanged=()=>new SubmissionDeletionConflict(409,'SUBMISSION_EDIT_CONFLICT','Bài nộp đã thay đổi hoặc chưa được xác nhận. Hãy tải lại và kiểm tra bảng điểm; chưa xóa bài nộp.');

export async function deleteConfirmedSubmission(actorId:string,id:string,revision:string,session?:SessionIdentity):Promise<void>{
  if(!validSubmissionRevision(revision))throw submissionChanged();
  await prisma.$transaction(async tx=>{
    const [actor]=await tx.$queryRaw<{id:string;role:string;phone:string;passwordHash:string}[]>(
      Prisma.sql`SELECT id, role, phone, "passwordHash" FROM users WHERE id=${actorId} FOR UPDATE`
    );
    if(!actor||!isAdminOrOwner(actor))throw new SubmissionDeletionConflict(403,'SUBMISSION_DELETE_FORBIDDEN','Bạn không có quyền xóa bài nộp.');
    requireLockedCredential(session,actor);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM submissions WHERE id=${id} FOR UPDATE`);
    const row=await tx.submission.findUnique({where:{id}});
    if(!row||submissionEditRevision(row)!==revision)throw submissionChanged();
    await tx.submission.delete({where:{id}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}
