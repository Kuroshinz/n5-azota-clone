import {Prisma} from '@prisma/client';
import {prisma,isDatabaseConfigured} from './prisma';
import {lockSessionActor,type SessionIdentity} from './sessionAuthority';

type Reader=SessionIdentity&{role:string;phone?:string;fullName:string};

/** Read the paper and its access policy from one snapshot. A signed-in
 * reader must retain the credential and current role throughout the read.
 * Do not lock exam rows: mutations take exam locks before account locks. */
export function withExamRead<T>(identity:Reader|null,read:(tx:Prisma.TransactionClient,actor:Reader|null)=>Promise<T>):Promise<T>{
  if(!isDatabaseConfigured)return read(prisma,identity);
  return prisma.$transaction(async tx=>{
    if(!identity)return read(tx,null);
    const current=await lockSessionActor(tx,identity);
    return read(tx,{userId:current.id,role:current.role,phone:current.phone,fullName:identity.fullName});
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}
