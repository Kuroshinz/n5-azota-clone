import {pendingDraftProof} from './attemptDraft';

export type ConfirmedAttemptReceipt = NonNullable<ReturnType<typeof pendingDraftProof>> & {submissionId:string};

export function confirmedReceiptKey(index:string) {
  if(!/^zenox:attempt:index:1:[a-f0-9]{64}$/.test(index))throw new Error('Invalid draft index');
  return index.replace(':index:',':receipt:');
}

/** Only retain the signed proof and official ID, never the answers or candidate details. */
export function readConfirmedReceipt(raw:string|null):ConfirmedAttemptReceipt|null {
  if(raw===null)return null;
  try{
    const value=JSON.parse(raw);
    if(!value||typeof value.submissionId!=='string'||!/^sub-[a-f0-9]{64}$/.test(value.submissionId))return null;
    const proof=pendingDraftProof(JSON.stringify({...value,submitted:true}));
    return proof?{...proof,submissionId:value.submissionId}:null;
  }catch{return null;}
}

/** Preserve the first receipt in this tab. Never erase a draft if storing proof fails. */
export function storeConfirmedReceipt(storage:Pick<Storage,'getItem'|'setItem'>,index:string,value:ConfirmedAttemptReceipt) {
  try{
    const key=confirmedReceiptKey(index);
    const clean=readConfirmedReceipt(JSON.stringify(value));
    if(!clean)return false;
    const raw=JSON.stringify(clean),previous=storage.getItem(key);
    if(previous!==null)return previous===raw;
    storage.setItem(key,raw);
    return storage.getItem(key)===raw;
  }catch{return false;}
}
