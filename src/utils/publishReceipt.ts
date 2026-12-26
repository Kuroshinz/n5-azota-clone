export type PublishIdentity={id:string;createdAt:string};
export const publishReceiptKey=(actor:string)=>'zenox:publish-receipt:1:'+actor;
export function readPublishReceipt(raw:string,actor:string):PublishIdentity|null {
  try{
    const value=JSON.parse(raw);
    if(!value||value.actorId!==actor||typeof value.id!=='string'||
      !/^exam-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.id)||
      typeof value.createdAt!=='string'||new Date(value.createdAt).toISOString()!==value.createdAt)return null;
    return {id:value.id,createdAt:value.createdAt};
  }catch{return null;}
}
export const serializePublishReceipt=(actor:string,identity:PublishIdentity)=>JSON.stringify({actorId:actor,...identity});
export function matchesPublishReceipt(exam:unknown,actor:string,identity:PublishIdentity):boolean {
  if(!exam||typeof exam!=='object')return false;
  const e=exam as Record<string,unknown>;
  return e.id===identity.id&&e.authorId===actor&&e.createdAt===identity.createdAt&&typeof e.title==='string'&&
    typeof e.editRevision==='string'&&/^[a-f0-9]{64}$/.test(e.editRevision);
}
