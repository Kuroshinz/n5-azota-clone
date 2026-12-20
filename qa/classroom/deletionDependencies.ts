import { Prisma } from '@prisma/client';
import { classroomQaEnabled } from './guard';

// QA-only cross-module dependency check. Use the caller's transaction after
// locking the parent rows; the FK protects against concurrent inserts.
export async function hasClassroomExamDependencies(tx: Prisma.TransactionClient, ids: string[]): Promise<boolean> {
  if (!classroomQaEnabled() || !ids.length) return false;
  const [row] = await tx.$queryRaw<{ blocked: boolean }[]>(
    Prisma.sql`SELECT EXISTS(SELECT 1 FROM qa_assignments WHERE exam_id IN (${Prisma.join(ids)})) AS blocked`
  );
  return row.blocked;
}

export async function hasClassroomAccountDependencies(tx: Prisma.TransactionClient, ids: string[]): Promise<boolean> {
  if (!classroomQaEnabled() || !ids.length) return false;
  const [row] = await tx.$queryRaw<{ blocked: boolean }[]>(
    Prisma.sql`WITH targets AS (SELECT unnest(ARRAY[${Prisma.join(ids)}]::text[]) AS id)
    SELECT EXISTS(
      SELECT 1 FROM qa_classrooms WHERE owner_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_class_members WHERE user_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_class_join_requests WHERE user_id IN (SELECT id FROM targets) OR decided_by IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_assignment_roster WHERE user_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_assignment_cancellations WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_assignment_revocations WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_makeup_grants WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM qa_attempt_extensions WHERE actor_id IN (SELECT id FROM targets)
    ) AS blocked`
  );
  return row.blocked;
}
