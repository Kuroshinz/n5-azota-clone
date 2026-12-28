export type ClassCreationIntent={actorId:string;requestId:string;name:string};
export const classCreationKey=(actorId:string)=>'zenox:classroom-class-creation:1:'+actorId;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function readClassCreationIntent(raw:string,actorId:string):ClassCreationIntent|null{
 try{
  const v:unknown=JSON.parse(raw);
  if(!record(v)||v.actorId!==actorId||typeof v.requestId!=='string'||!uuid.test(v.requestId)||typeof v.name!=='string'||v.name!==v.name.trim()||!v.name||v.name.length>120)return null;
  return {actorId,requestId:v.requestId.toLowerCase(),name:v.name};
 }catch{return null;}
}
export async function matchesClassCreationReceipt(value:unknown,expected:ClassCreationIntent){
 if(!record(value)||value.success!==true||!record(value.receipt))return false;
 const r=value.receipt;
 if(r.actorId!==expected.actorId||r.requestId!==expected.requestId||r.name!==expected.name)return false;
 const bytes=new TextEncoder().encode(JSON.stringify(['classroom-class-v1',expected.actorId,expected.requestId]));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return value.id==='class-'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
