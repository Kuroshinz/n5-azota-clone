import type {Prisma} from '@prisma/client';
export type ClassroomRole='teacher'|'student';
export async function readClassroomRole(tx:Pick<Prisma.TransactionClient,'$queryRaw'>,actorId:string):Promise<ClassroomRole|null>{
  const [profile]=await tx.$queryRaw<{role:ClassroomRole}[]>`SELECT role FROM zenox_classroom_profiles WHERE user_id=${actorId}`;
  return profile?.role??null;
}
