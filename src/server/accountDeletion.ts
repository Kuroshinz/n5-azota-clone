import {requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import { Prisma } from '@prisma/client';
import { isAdminOrOwner, isOwner } from './authService';
import { prisma } from './prisma';
import { hasClassroomAccountDependencies } from '../../qa/classroom/deletionDependencies';
import {accountEditRevision,type AccountRevisionRow,type AccountRevision} from './accountRevision';

export const accountDeletionBlocked = 'Không thể xóa tài khoản đã tạo đề hoặc có bài nộp. Giữ lại tài khoản để bảo toàn lịch sử và quyền xem kết quả.';

export class AccountDeletionConflict extends Error {
  constructor(public status: 403 | 404 | 409, public code: string, message: string) {
    super(message);
  }
}

type Account = AccountRevisionRow&{passwordHash:string|null};

// Lock the acting account and every target in a stable order. FK inserts
// take a conflicting key-share lock on users, so counts after locking are
// authoritative even when a submission or exam was created concurrently.
export async function deleteUnusedAccounts(actorId: string, ids: string[], expected?:AccountRevision[],session?:SessionIdentity): Promise<number> {
  const targets = [...new Set(ids)].sort();
  const lockIds = [...new Set([actorId, ...targets])].sort();
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Account[]>(
      Prisma.sql`SELECT id, role, phone, CASE WHEN id=${actorId} THEN "passwordHash" ELSE NULL END AS "passwordHash", "fullName", email, "createdAt", "updatedAt" FROM users WHERE id IN (${Prisma.join(lockIds)}) ORDER BY id FOR UPDATE`
    );
    const actor = rows.find(row => row.id === actorId);
    if (!actor || !isAdminOrOwner(actor)) {
      throw new AccountDeletionConflict(403, 'USER_DELETE_FORBIDDEN', 'Bạn không có quyền xóa tài khoản.');
    }
    requireLockedCredential(session,actor);
    const selected = targets.map(id => rows.find(row => row.id === id));
    if (selected.some(row => !row)) {
      throw new AccountDeletionConflict(expected?409:404, expected?'USER_EDIT_CONFLICT':'USER_NOT_FOUND', 'Có tài khoản không còn tồn tại. Tải lại danh sách; chưa xóa tài khoản nào.');
    }
    if (selected.some(row => row!.id === actorId || isOwner(row) || (isAdminOrOwner(row) && !isOwner(actor)))) {
      throw new AccountDeletionConflict(403, 'USER_DELETE_FORBIDDEN', 'Danh sách chứa tài khoản được bảo vệ. Chưa xóa tài khoản nào.');
    }
    if(expected){
      const revisions=new Map(expected.map(entry=>[entry.id,entry.revision]));
      if(revisions.size!==targets.length||selected.some(row=>accountEditRevision(row!)!==revisions.get(row!.id))){
        throw new AccountDeletionConflict(409,'USER_EDIT_CONFLICT','Tài khoản đã thay đổi kể từ lúc xác nhận. Tải lại danh sách và kiểm tra; chưa xóa tài khoản nào.');
      }
    }
    const examCount = await tx.exam.count({where:{authorId:{in:targets}}});
    const submissionCount = await tx.submission.count({where:{userId:{in:targets}}});
    if (examCount || submissionCount) {
      throw new AccountDeletionConflict(409, 'USER_HAS_RECORDS', accountDeletionBlocked);
    }
    if (await hasClassroomAccountDependencies(tx, targets)) {
      throw new AccountDeletionConflict(409, 'USER_HAS_CLASSROOM_RECORDS', 'Tài khoản có liên kết lớp học hoặc lịch sử giao đề. Hãy giữ lại để bảo toàn hồ sơ và bảng điểm.');
    }
    const result = await tx.user.deleteMany({where:{id:{in:targets}}});
    return result.count;
  }, {isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}
