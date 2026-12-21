import {Prisma} from '@prisma/client';
import {NextResponse} from 'next/server';
import {prisma} from './prisma';
import {isAdminOrOwner} from './authService';
import {authErrorResponse} from './authErrors';
import {lockSessionActor,type SessionIdentity} from './sessionAuthority';

export const privateReadHeaders={'Cache-Control':'private, no-store'};
class AdminReadForbidden extends Error {}

/** Hold current manager authority for the entire sensitive snapshot.
 * No exam or submission row locks: readers must not invert the write lock order.
 * A concurrent credential/role change either waits or makes the snapshot fail closed. */
export function withAdminRead<T>(identity:SessionIdentity,read:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  return prisma.$transaction(async tx=>{
    const actor=await lockSessionActor(tx,identity);
    if(!isAdminOrOwner(actor))throw new AdminReadForbidden();
    return read(tx);
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}
export function adminReadFailure(error:unknown){
  if(error instanceof AdminReadForbidden)return NextResponse.json({success:false,error:'Bạn không có quyền truy cập'},{status:403,headers:privateReadHeaders});
  return authErrorResponse(error);
}
