import {createHmac,randomBytes} from 'node:crypto';
const fallback=randomBytes(32);

export type AccountRevisionRow={id:string;role:string;phone:string;fullName:string;email:string|null;createdAt:Date;updatedAt:Date};
export type AccountRevision={id:string;revision:string};
export function accountEditRevision(row:AccountRevisionRow){
  const secret=process.env.EXAM_PIN_SECRET||process.env.DATABASE_URL||process.env.JWT_SECRET;
  if(!secret&&process.env.NODE_ENV==='production')throw new Error('Missing account security configuration');
  // Use only account metadata and the existing update timestamp; never expose the
  // stored password hash or the underlying revision fields to the client.
  return createHmac('sha256',secret||fallback).update(JSON.stringify([
    'zenox-account-edit-v1',row.id,row.role,row.phone,row.fullName,row.email,row.createdAt,row.updatedAt
  ])).digest('hex');
}
export function validAccountRevision(value:unknown):value is string{
  return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
}
export function parseAccountRevisions(value:unknown,ids:string[]):AccountRevision[]|null{
  if(!Array.isArray(value)||value.length!==new Set(ids).size)return null;
  const keys=new Set(ids);
  for(const entry of value){
    if(!entry||typeof entry!=='object'||!keys.delete(entry.id)||!validAccountRevision(entry.revision))return null;
  }
  return value;
}
