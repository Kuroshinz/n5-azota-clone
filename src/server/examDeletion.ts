import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { hasClassroomExamDependencies } from '../../qa/classroom/deletionDependencies';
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
export async function deleteEmptyExams(ids: string[],expected?:{id:string;revision:string}): Promise<number> {
  const unique = [...new Set(ids)].sort();
  if (!unique.length) return 0;
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{id: string}[]>(
      Prisma.sql`SELECT id FROM exams WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`
    );
    const existingIds = locked.map(row => row.id);
    if (!existingIds.length) return 0;
    // Re-check the exact authorized/confirmed row after locking it. This
    // closes the gap where ownership or content changes during the request.
    if(expected){
      if(existingIds.length!==1||existingIds[0]!==expected.id)throw new ExamEditConflict();
      const row=await tx.exam.findUnique({where:{id:expected.id}});
      if(!row||rowEditRevision(row)!==expected.revision)throw new ExamEditConflict();
    }
    const count = await tx.submission.count({where:{examId:{in:existingIds}}});
    if (count > 0) throw new ExamHasSubmissions();
    if (await hasClassroomExamDependencies(tx, existingIds)) throw new ExamHasAssignments();
    const result = await tx.exam.deleteMany({where:{id:{in:existingIds}}});
    return result.count;
  }, {isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted});
}
