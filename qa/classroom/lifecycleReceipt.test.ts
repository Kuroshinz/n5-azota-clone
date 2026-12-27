import {expect,it} from 'vitest';
import {matchesLifecycleReceipt} from './lifecycleReceipt';
const intent={actorId:'teacher',assignmentId:'assignment',action:'extend_attempt',attemptId:'attempt',minutes:15};
const result={success:true,receipt:intent,deadline:'2026-12-27T13:30:00.000Z'};
it('requires the exact teacher action, assignment, target and duration before changing gradebook state',()=>{
  expect(matchesLifecycleReceipt(result,intent)).toBe(true);
  expect(matchesLifecycleReceipt({...result,receipt:undefined},intent)).toBe(false);
  for(const patch of [{actorId:'other'},{assignmentId:'other'},{action:'grant_makeup'},{attemptId:'other'},{minutes:30}]){
    expect(matchesLifecycleReceipt({...result,receipt:{...intent,...patch}},intent)).toBe(false);
  }
  expect(matchesLifecycleReceipt({...result,deadline:'invalid'},intent)).toBe(false);
});
it('requires the correct student for revocation and makeup and assignment for cancellation',()=>{
  for(const action of ['revoke_student','grant_makeup','cancel_assignment']){
    const expected={actorId:'teacher',assignmentId:'a',action,...action==='cancel_assignment'?{}:{studentId:'student'},...action==='grant_makeup'?{minutes:10}:{}};
    const response={success:true,receipt:expected,revokedAt:'2026-12-27T13:30:00.000Z',closesAt:'2026-12-27T13:30:00.000Z'};
    expect(matchesLifecycleReceipt(response,expected)).toBe(true);
    expect(matchesLifecycleReceipt({...response,receipt:{...expected,assignmentId:'b'}},expected)).toBe(false);
    if(action!=='cancel_assignment')expect(matchesLifecycleReceipt({...response,receipt:{...expected,studentId:'other'}},expected)).toBe(false);
  }
});
