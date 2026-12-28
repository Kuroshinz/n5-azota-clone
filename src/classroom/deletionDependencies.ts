import { Prisma } from '@prisma/client';
import {classroomSchemaReady} from './readiness';

// Cross-module dependency check. Use the caller's transaction after
// locking the parent rows; the assignment source guard requires a live locked exam at creation.
export async function hasClassroomExamDependencies(tx: Prisma.TransactionClient, ids: string[]): Promise<boolean> {
  if (!ids.length || !await classroomSchemaReady(tx)) return false;
  const [row] = await tx.$queryRaw<{ blocked: boolean }[]>(
    Prisma.sql`SELECT EXISTS(SELECT 1 FROM zenox_assignments WHERE exam_id IN (${Prisma.join(ids)})) AS blocked`
  );
  return row.blocked;
}

export async function hasClassroomAccountDependencies(tx: Prisma.TransactionClient, ids: string[]): Promise<boolean> {
  if (!ids.length || !await classroomSchemaReady(tx)) return false;
  const [row] = await tx.$queryRaw<{ blocked: boolean }[]>(
    Prisma.sql`WITH targets AS (SELECT unnest(ARRAY[${Prisma.join(ids)}]::text[]) AS id)
    SELECT EXISTS(
      SELECT 1 FROM zenox_classrooms WHERE owner_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_class_members WHERE user_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_class_join_requests WHERE user_id IN (SELECT id FROM targets) OR decided_by IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_assignment_roster WHERE user_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_assignment_cancellations WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_assignment_revocations WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_makeup_grants WHERE actor_id IN (SELECT id FROM targets)
      UNION ALL SELECT 1 FROM zenox_attempt_extensions WHERE actor_id IN (SELECT id FROM targets)
    ) AS blocked`
  );
  return row.blocked;
}
