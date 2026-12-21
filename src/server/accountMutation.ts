import {requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import {InvalidAuthSession} from './authErrors';
import {Prisma} from '@prisma/client';
import {prisma} from './prisma';
import {authService,isAdminOrOwner,isOwner,isSovereignOwnerPhone,resolveEffectiveRole,SUPER_ADMIN_CONFIG} from './authService';
import {passwordIsSupported} from './recoveryCodes';
import {accountEditRevision,validAccountRevision,type AccountRevision,type AccountRevisionRow} from './accountRevision';

export class AccountMutationError extends Error {
  constructor(public status:400|403|404|409|503, public code:string,message:string){super(message);}
}
const invalid=(message:string)=>new AccountMutationError(400,'USER_INVALID',message);
const forbidden=()=>new AccountMutationError(403,'USER_MUTATION_FORBIDDEN','Bạn không có quyền thay đổi tài khoản này.');
const stale=()=>new AccountMutationError(409,'USER_EDIT_CONFLICT','Tài khoản đã thay đổi kể từ lúc xác nhận. Hãy tải lại danh sách và kiểm tra.');
export const validAccountId=(id:unknown):id is string=>typeof id==='string'&&id.trim().length>0&&id.length<=128;
export function singleAccountRevision(id:string,value:unknown):AccountRevision[]|undefined{
  if(value===undefined)return undefined;
  if(!validAccountRevision(value))throw invalid('Phiên bản tài khoản không hợp lệ.');
  return [{id,revision:value}];
}
export type AccountChanges={fullName?:string;phone?:string;email?:string|null;role?:'USER'|'ADMIN';newPassword?:string};
export function validateAccountChanges(input:Record<string,unknown>):AccountChanges{
  const data:AccountChanges={};
  if(input.fullName!==undefined){
    if(typeof input.fullName!=='string'||input.fullName.trim().length<2||input.fullName.trim().length>200)throw invalid('Họ và tên phải từ 2 đến 200 ký tự.');
    data.fullName=input.fullName.trim();
  }
  if(input.phone!==undefined){
    if(typeof input.phone!=='string'||input.phone.trim().length<9||input.phone.trim().length>32)throw invalid('Số điện thoại không hợp lệ.');
    if(isSovereignOwnerPhone(input.phone))throw forbidden();
    data.phone=input.phone.trim();
  }
  if(input.email!==undefined){
    if(input.email!==null&&typeof input.email!=='string')throw invalid('Email không hợp lệ.');
    const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
    if(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))throw invalid('Email không hợp lệ.');
    data.email=email||null;
  }
  if(input.role!==undefined){
    if(input.role!=='USER'&&input.role!=='ADMIN')throw invalid('Vai trò không hợp lệ.');
    data.role=input.role;
  }
  if(input.newPassword!==undefined){
    if(!passwordIsSupported(input.newPassword))throw invalid('Mật khẩu mới tối thiểu 8 ký tự và tối đa 72 byte.');
    data.newPassword=input.newPassword as string;
  }
  if(!Object.keys(data).length)throw invalid('Không có thay đổi để lưu.');
  return data;
}
const safeFields={id:true,fullName:true,phone:true,email:true,role:true,createdAt:true,updatedAt:true} as const;

export async function mutateAccounts(actorId:string,ids:string[],changes:AccountChanges,expected?:AccountRevision[],options:{ownerOnly?:boolean;roleOnly?:boolean;bulk?:boolean;session?:SessionIdentity}={}){
  const targets=[...new Set(ids)].sort();
  if(!targets.length||targets.length>500||!targets.every(validAccountId))throw invalid('Danh sách tài khoản không hợp lệ.');
  const lockIds=[...new Set([actorId,...targets])].sort();
  // Hash once outside the transaction to keep row lock duration short. Actual
  // permission and revision checks happen on current rows after taking locks.
  const {newPassword,...metadata}=changes;
  const data:Prisma.UserUpdateManyMutationInput={...metadata,...(newPassword!==undefined?{passwordHash:await authService.hashPassword(newPassword)}:{})};
  try{
    return await prisma.$transaction(async tx=>{
      const rows=await tx.$queryRaw<(AccountRevisionRow&{passwordHash:string|null})[]>(Prisma.sql`SELECT id, role, phone, CASE WHEN id=${actorId} THEN "passwordHash" ELSE NULL END AS "passwordHash", "fullName", email, "createdAt", "updatedAt" FROM users WHERE id IN (${Prisma.join(lockIds)}) ORDER BY id FOR UPDATE`);
      const actor=rows.find(row=>row.id===actorId);
      if(!actor||!isAdminOrOwner(actor)||(options.ownerOnly&&!isOwner(actor)))throw forbidden();
      requireLockedCredential(options.session,actor);
      if(changes.role!==undefined&&!isOwner(actor)&&(!options.roleOnly||changes.role!=='USER'))throw forbidden();
      const selected=targets.map(id=>rows.find(row=>row.id===id));
      if(selected.some(row=>!row))throw expected?stale():new AccountMutationError(404,'USER_NOT_FOUND','Có tài khoản không còn tồn tại; chưa lưu thay đổi nào.');
      if(selected.some(row=>isOwner(row)||(isAdminOrOwner(row)&&!isOwner(actor))||(row!.id===actorId&&(changes.role==='USER'||options.bulk))))throw forbidden();
      if(expected){
        const revisions=new Map(expected.map(e=>[e.id,e.revision]));
        if(revisions.size!==targets.length||selected.some(row=>accountEditRevision(row!)!==revisions.get(row!.id)))throw stale();
      }
      if(options.bulk){
        const result=await tx.user.updateMany({where:{id:{in:targets}},data});
        if(result.count!==targets.length)throw stale();
        return {count:result.count,user:null};
      }
      const row=await tx.user.update({where:{id:targets[0]},data,select:safeFields});
      return {count:1,user:{id:row.id,fullName:row.fullName,phone:row.phone,email:row.email,createdAt:row.createdAt,role:resolveEffectiveRole(row.phone,row.role),editRevision:accountEditRevision(row)}};
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
  }catch(error){
    if(error instanceof AccountMutationError||error instanceof InvalidAuthSession)throw error;
    if((error as {code?:string})?.code==='P2002')throw new AccountMutationError(409,'USER_IDENTITY_CONFLICT','Email hoặc số điện thoại đã được sử dụng. Chưa lưu thay đổi nào.');
    throw new AccountMutationError(503,'USER_MUTATION_UNCONFIRMED','Chưa xác nhận được thay đổi tài khoản. Tải lại danh sách để kiểm tra.');
  }
}


// Account creation is an authority-bearing write too. Prepare validated data
// and the password hash before locking; the current actor authorizes the insert.
export async function createManagedAccount(actorId:string,input:Record<string,unknown>,session?:SessionIdentity){
  const data=validateAccountChanges({fullName:input.fullName,phone:input.phone,email:input.email,role:input.role??'USER',newPassword:input.password});
  if(!data.fullName||!data.phone||!data.newPassword)throw invalid('Thiếu thông tin tài khoản.');
  if(data.email&&data.email===SUPER_ADMIN_CONFIG.email)throw invalid('Email này được bảo lưu.');
  const {newPassword,fullName,phone,email,role}=data;
  const passwordHash=await authService.hashPassword(newPassword);
  try{
    return await prisma.$transaction(async tx=>{
      const [actor]=await tx.$queryRaw<{id:string;role:string;phone:string;passwordHash:string}[]>(Prisma.sql`SELECT id, role, phone, "passwordHash" FROM users WHERE id=${actorId} FOR UPDATE`);
      if(!actor||!isAdminOrOwner(actor)||(role==='ADMIN'&&!isOwner(actor)))throw forbidden();
      requireLockedCredential(session,actor);
      const row=await tx.user.create({data:{fullName,phone,email:email??null,role:role??'USER',passwordHash},select:safeFields});
      return {id:row.id,fullName:row.fullName,phone:row.phone,email:row.email,createdAt:row.createdAt,role:resolveEffectiveRole(row.phone,row.role),editRevision:accountEditRevision(row)};
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
  }catch(error){
    if(error instanceof AccountMutationError||error instanceof InvalidAuthSession)throw error;
    if((error as {code?:string})?.code==='P2002')throw new AccountMutationError(409,'USER_IDENTITY_CONFLICT','Email hoặc số điện thoại đã được sử dụng. Chưa tạo tài khoản.');
    throw new AccountMutationError(503,'USER_MUTATION_UNCONFIRMED','Chưa xác nhận được việc tạo tài khoản. Tải lại danh sách trước khi thử lại.');
  }
}
