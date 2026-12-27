import {describe,expect,it} from 'vitest';
import {matchesAttemptLease} from '../src/utils/attemptLease';

const binding={examId:'exam',attemptId:'ec9b98f1-b354-456f-b9c4-ced637caef00',examVersion:'a'.repeat(64),userId:null};
const now=1760000000000,deadline=now+60000;
const lease={success:true,...binding,serverNow:now,deadline,attemptToken:now+'.'+deadline+'.'+'b'.repeat(64)};
describe('attempt lease receipt integrity',()=>{
  it('accepts the exact issued guest/account envelope, including a boundary-zero window',()=>{
    expect(matchesAttemptLease(lease,binding)).toBe(true);
    expect(matchesAttemptLease({...lease,userId:'student'}, {...binding,userId:'student'})).toBe(true);
    expect(matchesAttemptLease({...lease,deadline:now,attemptToken:now+'.'+now+'.'+'b'.repeat(64)},binding)).toBe(true);
  });
  it('rejects foreign exam, version, attempt, identity and incomplete envelopes',()=>{
    for(const change of [{examId:'foreign'},{attemptId:'other'},{examVersion:'f'.repeat(64)},{userId:'other'},{userId:undefined},{success:false},{attemptToken:undefined}]){
      expect(matchesAttemptLease({...lease,...change},binding)).toBe(false);
    }
    expect(matchesAttemptLease(null,binding)).toBe(false);
  });
  it('rejects malformed and inconsistent signed token timestamps before the client opens a sheet',()=>{
    for(const change of [{deadline:deadline+1},{serverNow:now-1},{deadline:NaN},{deadline:deadline+0.5},{attemptToken:'bad'},{deadline:now-1,attemptToken:now+'.'+(now-1)+'.'+'b'.repeat(64)},{deadline:now+18000001,attemptToken:now+'.'+(now+18000001)+'.'+'b'.repeat(64)}]){
      expect(matchesAttemptLease({...lease,...change},binding)).toBe(false);
    }
  });
});
