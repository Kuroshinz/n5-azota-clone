import {describe,expect,it} from 'vitest';
import {practiceSlot,practiceRetakeHref} from '../src/utils/practiceRetake';
import {draftKey,draftIndexKey} from '../src/utils/attemptDraft';
import {confirmedReceiptKey} from '../src/utils/confirmedAttemptReceipt';
describe('same-tab practice retakes',()=>{
  const prior='sub-'+'a'.repeat(64), next='sub-'+'b'.repeat(64);
  it('uses one stable URL for retaking a confirmed result',()=>{
    expect(practiceRetakeHref('paper / 1',prior)).toBe('/exam/paper%20%2F%201?practiceFrom='+prior);
    expect(practiceRetakeHref('paper', 'invalid')).toBe('/exam/paper');
    expect(practiceSlot('invalid')).toBeUndefined();
  });
  it('keeps old draft and receipt namespaces separate across retakes and identities',async()=>{
    const original=await draftIndexKey('paper','account:1',false);
    const first=await draftIndexKey('paper','account:1',false,prior);
    const second=await draftIndexKey('paper','account:1',false,next);
    const other=await draftIndexKey('paper','account:2',false,prior);
    expect(new Set([original,first,second,other].map(confirmedReceiptKey)).size).toBe(4);
    const q=await Promise.all([undefined,prior,next].map(slot=>draftKey('paper','account:1',false,[],slot)));
    expect(new Set(q).size).toBe(3);
    expect(await draftIndexKey('paper','account:1',false,prior)).toBe(first);
  });
});
