import {describe,it,expect} from 'vitest';
import {publishReceiptKey,readPublishReceipt,serializePublishReceipt,matchesPublishReceipt} from '@/utils/publishReceipt';
const who='teacher',identity={id:'exam-7710a92b-5ba5-4d4b-9b43-402b61f47b90',createdAt:'2026-12-26T12:50:00.123Z'};
describe('teacher publication receipt',()=>{
  it('persists only exact actor/id/creation time, rejects malformed or other account data',()=>{
    const raw=serializePublishReceipt(who,identity);
    expect(JSON.parse(raw)).toEqual({actorId:who,...identity});
    expect(readPublishReceipt(raw,who)).toEqual(identity);
    expect(readPublishReceipt(raw,'other')).toBeNull();
    expect(readPublishReceipt('bad',who)).toBeNull();
    expect(readPublishReceipt(serializePublishReceipt(who,{...identity,createdAt:'bad'}),who)).toBeNull();
    expect(readPublishReceipt(serializePublishReceipt(who,{...identity,id:'paper'}),who)).toBeNull();
    expect(publishReceiptKey(who)).not.toBe(publishReceiptKey('other'));
  });
  it('accepts only the current owned record for that exact identity, not a public learner paper',()=>{
    const exam={...identity,authorId:who,title:'Current Title',editRevision:'a'.repeat(64)};
    expect(matchesPublishReceipt(exam,who,identity)).toBe(true);
    expect(matchesPublishReceipt({...exam,authorId:'other'},who,identity)).toBe(false);
    expect(matchesPublishReceipt({...exam,createdAt:'2026-12-26T12:50:01.123Z'},who,identity)).toBe(false);
    expect(matchesPublishReceipt({...exam,editRevision:undefined},who,identity)).toBe(false);
    expect(matchesPublishReceipt(null,who,identity)).toBe(false);
  });
});
