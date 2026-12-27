import {describe,it,expect} from 'vitest';
import {matchesClassroomStart,matchesClassroomSubmission} from './attemptReceipt';
const id='b6a87c93-46d9-4573-8ef8-61fa14486790',binding={actorId:'student',assignmentId:'a',version:'b'.repeat(64),attemptId:id};
const start={actorId:binding.actorId,assignmentId:binding.assignmentId,version:binding.version,id,deadline:'2026-12-27T03:00:00.000Z',serverNow:1760000000000,submitted:false,questions:[{id:1}]};
const receipt={success:true,receipt:binding,alreadySubmitted:false,result:{score:10,totalScore:10}};
describe('classroom exact receipt correlation',()=>{
  it('accepts only the intended student, assignment, version and known attempt',()=>{
    expect(matchesClassroomStart(start,binding)).toBe(true);
    expect(matchesClassroomStart(start,{...binding,attemptId:null,version:undefined})).toBe(true);
    for(const change of [{actorId:'other'},{assignmentId:'other'},{version:'other'},{id:'12'},{questions:[{id:1},{id:1}]},{deadline:'invalid'}])expect(matchesClassroomStart({...start,...change},binding)).toBe(false);
  });
  it('correlates first and duplicate hidden/visible receipts before draft cleanup',()=>{
    expect(matchesClassroomSubmission(receipt,binding)).toBe(true);
    expect(matchesClassroomSubmission({...receipt,alreadySubmitted:true,result:{score:null,totalScore:null}},binding)).toBe(true);
    for(const change of [{actorId:'other'},{assignmentId:'other'},{version:'other'},{attemptId:'other'}])expect(matchesClassroomSubmission({...receipt,receipt:{...binding,...change}},binding)).toBe(false);
    expect(matchesClassroomSubmission({...receipt,alreadySubmitted:undefined},binding)).toBe(false);
    expect(matchesClassroomSubmission({...receipt,result:{score:11,totalScore:10}},binding)).toBe(false);
  });
});
