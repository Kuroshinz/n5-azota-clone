import {describe,expect,it} from 'vitest';
import {matchesAttemptLease} from '../src/utils/attemptLease';

const binding={examId:'exam',attemptId:'ec9b98f1-b354-456f-b9c4-ced637caef00',examVersion:'a'.repeat(64),userId:null};
const now=1760000000000,deadline=now+60000;
const policy={durationMinutes:1,shuffleQuestions:false,shuffleOptions:true,enableProctoring:true,maxViolations:3};
const lease={success:true,...binding,serverNow:now,deadline,attemptToken:now+'.'+deadline+'.'+'b'.repeat(64),policy};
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

it('uses issued official deadline without stale lobby duration or schedule, retaining only earlier saved and practice cutoffs',async()=>{
  const {deadlineForIssuedLease}=await import('../src/utils/attemptLease');
  expect(deadlineForIssuedLease(deadline)).toBe(deadline);
  expect(deadlineForIssuedLease(deadline,deadline-5000)).toBe(deadline-5000);
  expect(deadlineForIssuedLease(deadline,deadline+5000)).toBe(deadline);
  expect(deadlineForIssuedLease(deadline,undefined,deadline-10000)).toBe(deadline-10000);
  expect(deadlineForIssuedLease(deadline,deadline-15000,deadline-10000)).toBe(deadline-15000);
});

it('requires the current attempt policy on the bound lease, rejecting missing and malformed controls',()=>{
  for(const policyChange of [undefined,null,{}, {...policy,durationMinutes:0},{...policy,durationMinutes:301},{...policy,shuffleQuestions:'false'},{...policy,shuffleOptions:null},{...policy,enableProctoring:1},{...policy,maxViolations:-1},{...policy,maxViolations:1.5}]){
    expect(matchesAttemptLease({...lease,policy:policyChange},binding)).toBe(false);
  }
  expect(matchesAttemptLease({...lease,policy:{...policy,maxViolations:0}},binding)).toBe(true);
});
