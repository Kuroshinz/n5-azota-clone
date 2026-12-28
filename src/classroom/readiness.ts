import type {Prisma} from '@prisma/client';
import {prisma,isDatabaseConfigured} from '../server/prisma';
// Applied last in the same migration transaction; absence is not permission
// to query non-existent classroom tables or to modify the database.
export async function classroomSchemaReady(tx:Pick<Prisma.TransactionClient,'$queryRaw'>=prisma):Promise<boolean>{
  if(!isDatabaseConfigured)return false;
  const [row]=await tx.$queryRaw<{ready:boolean}[]>`SELECT to_regclass('public.zenox_classroom_schema_v1') IS NOT NULL AND to_regclass('public.zenox_classroom_profiles') IS NOT NULL AS ready`;
  return row?.ready===true;
}
