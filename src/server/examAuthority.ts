import {Prisma} from '@prisma/client';
import {requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import {isAdminOrOwner} from './authService';
import {readClassroomRole} from '../classroom/role';

export type ExamMutationAuthority={actorId:string;adminOnly?:boolean;session?:SessionIdentity};
export class ExamMutationForbidden extends Error {
  readonly code='EXAM_MUTATION_FORBIDDEN';
  constructor(){super('Quyền quản lý đề đã thay đổi. Hãy tải lại danh sách; chưa lưu thay đổi nào.');}
}

/** Call only inside the same transaction, after locking the affected exam
 * rows. FOR SHARE conflicts with account UPDATE/DELETE but is compatible with
 * FK key-share locks taken by grading or exam ownership writes. */
export async function requireExamAuthority(tx:Prisma.TransactionClient,authority:ExamMutationAuthority,authorIds:readonly (string|null|undefined)[]=[]){
  const [actor]=await tx.$queryRaw<{id:string;role:string;phone:string;passwordHash:string}[]>(
    Prisma.sql`SELECT id, role, phone, "passwordHash" FROM users WHERE id=${authority.actorId} FOR SHARE`
  );
  if(!actor||actor.id!==authority.actorId||
    !isAdminOrOwner(actor)&&(authority.adminOnly||authorIds.some(id=>id!==actor.id))){
    throw new ExamMutationForbidden();
  }
  requireLockedCredential(authority.session,actor);
  // The account row lock serializes profile selection with authenticated writes.
  // System admin authority remains separate from classroom roles.
  if(authority.session&&!isAdminOrOwner(actor)&&await readClassroomRole(tx,actor.id)!=='teacher')throw new ExamMutationForbidden();
}
