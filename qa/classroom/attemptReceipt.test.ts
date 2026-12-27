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

it('rejects foreign review or gradebook receipts before displaying or exporting private records',async()=>{
  const {matchesClassroomReview,matchesClassroomGradebook}=await import('./attemptReceipt');
  const review={...binding,title:'QA',questions:[{id:1}],answers:{1:'A'},score:10,totalScore:10,submittedAt:'2026-12-27T03:00:00.000Z'};
  expect(matchesClassroomReview(review,binding)).toBe(true);
  for(const patch of [{actorId:'other'},{assignmentId:'other'},{version:'f'.repeat(64)},{questions:[]},{answers:null},{score:11}]){
    expect(matchesClassroomReview({...review,...patch},binding)).toBe(false);
  }
  expect(matchesClassroomReview(review,{...binding,version:undefined})).toBe(false);
  const gradebook={success:true,actorId:'teacher',assignmentId:binding.assignmentId,rows:[]};
  const expected={actorId:'teacher',assignmentId:binding.assignmentId};
  expect(matchesClassroomGradebook(gradebook,expected)).toBe(true);
  for(const patch of [{actorId:'other'},{assignmentId:'other'},{rows:null},{success:false}])expect(matchesClassroomGradebook({...gradebook,...patch},expected)).toBe(false);
});
