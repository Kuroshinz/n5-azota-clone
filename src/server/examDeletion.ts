import {requireExamAuthority,type ExamMutationAuthority} from './examAuthority';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import {hasClassroomExamDependencies} from '../classroom/deletionDependencies';
import {ExamEditConflict,rowEditRevision} from './examVersion';

export const examDeletionBlocked = 'Đề đã có bài nộp. Hãy chuyển đề sang riêng tư để giữ lại bảng điểm và lịch sử.';
export class ExamHasSubmissions extends Error {
  constructor() { super(examDeletionBlocked); }
}

export const examAssignmentDeletionBlocked = 'Đề đã được giao cho lớp. Hãy giữ lại đề để bảo toàn phiên bản và bảng điểm đã giao.';
export class ExamHasAssignments extends Error {
  constructor() { super(examAssignmentDeletionBlocked); }
}

// A PostgreSQL FK insert takes a key-share lock on its parent exam. Acquire
// FOR UPDATE (not NO KEY UPDATE) before counting, so a concurrent submission
// either commits before the count, or fails after the exam is deleted.
// Read committed ensures the count sees submissions committed while waiting.
export type ExamDeletionRevision = {id:string;revision:string};
export async function deleteEmptyExams(ids: string[],expected?:ExamDeletionRevision|ExamDeletionRevision[],authority?:ExamMutationAuthority,purgeCount?:number): Promise<number> {
  const unique = [...new Set(ids)].sort();
  const revisions=expected===undefined?null:new Map((Array.isArray(expected)?expected:[expected]).map(entry=>[entry.id,entry.revision]));
  if(revisions&&(revisions.size!==unique.length||unique.some(id=>!revisions.has(id))))throw new ExamEditConflict();
  if (!unique.length) return 0;
  if(purgeCount!==undefined&&(unique.length!==1||!authority||!revisions||!Number.isSafeInteger(purgeCount)||purgeCount<0))throw new ExamEditConflict();
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{id: string}[]>(
      Prisma.sql`SELECT id FROM exams WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`
    );
    const existingIds = locked.map(row => row.id);
    // Every confirmed row must still exist and match under the same locks.
    // A missing/edited sibling aborts the entire confirmed bulk deletion.
    if(revisions&&(existingIds.length!==unique.length||existingIds.some(id=>!revisions.has(id))))throw new ExamEditConflict();
    const rows=revisions||authority&&!authority.adminOnly ? await tx.exam.findMany({where:{id:{in:existingIds}}}) : [];
    if(authority)await requireExamAuthority(tx,authority,rows.map(row=>row.authorId));
    if(revisions&&(rows.length!==existingIds.length||rows.some(row=>rowEditRevision(row)!==revisions.get(row.id))))throw new ExamEditConflict();
    if(authority&&!authority.adminOnly&&rows.length!==existingIds.length)throw new ExamEditConflict();
    if (!existingIds.length) return 0;
    if(purgeCount===undefined&&await hasClassroomExamDependencies(tx,existingIds))throw new ExamHasAssignments();
    const count = await tx.submission.count({where:{examId:{in:existingIds}}});
    if(purgeCount!==undefined){
      if(count!==purgeCount)throw new ExamEditConflict('Số bài nộp đã thay đổi. Tải lại danh sách và xác nhận lại trước khi xóa vĩnh viễn.');
    }else if(count>0)throw new ExamHasSubmissions();
    const result = await tx.exam.deleteMany({where:{id:{in:existingIds}}});
    return result.count;
  }, {isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted});
}
