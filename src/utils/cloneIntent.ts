export type CloneIntent={actorId:string;sourceId:string;revision:string;requestId:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validCloneRequest=(value:unknown):value is string=>typeof value==='string'&&uuid.test(value);
export const cloneIntentKey=(actor:string)=>'zenox:clone-intent:1:'+actor;
export function readCloneIntent(raw:string,actor:string):CloneIntent|null {
  try{
    const v=JSON.parse(raw);
    if(!v||v.actorId!==actor||typeof v.sourceId!=='string'||!v.sourceId||v.sourceId.length>200||
      typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision)||!validCloneRequest(v.requestId))return null;
    return {actorId:v.actorId,sourceId:v.sourceId,revision:v.revision,requestId:v.requestId};
  }catch{return null;}
}
