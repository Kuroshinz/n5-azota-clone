import {describe,expect,it} from 'vitest';
import {guestIdentityError,MAX_GUEST_LABEL_CHARS,validGuestLabel} from '../src/utils/guestIdentity';
import {validGuestLabel as serverGuestLabel} from '../src/server/submissionPayload';

describe('guest identity entry boundary',()=>{
  it('shares the unchanged server limit, including Vietnamese and UTF-16 length',()=>{
    expect(MAX_GUEST_LABEL_CHARS).toBe(512);
    for(const value of [undefined,null,'','á'.repeat(512),'😀'.repeat(256),'á'.repeat(513),'😀'.repeat(257),12,{}]){
      expect(validGuestLabel(value)).toBe(serverGuestLabel(value));
    }
    expect(guestIdentityError('á'.repeat(512),'😀'.repeat(256))).toBeNull();
    expect(guestIdentityError('á'.repeat(513),'')).toMatch(/Họ tên/);
    expect(guestIdentityError('QA','😀'.repeat(257))).toMatch(/lớp/);
  });
  it('normalizes exactly the values that will be sent and keeps name required',()=>{
    expect(guestIdentityError('   ','QA')).toMatch(/họ và tên/);
    expect(guestIdentityError('  QA Guest  ','  '+'á'.repeat(512)+'  ')).toBeNull();
    expect(guestIdentityError('QA Guest','')).toBeNull();
  });
});
