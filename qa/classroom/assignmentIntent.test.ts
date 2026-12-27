import {describe,expect,it} from 'vitest';
import {assignmentIntentKey,readAssignmentIntent,definiteAssignmentRefusal} from './assignmentIntent';
const intent={actorId:'teacher',requestId:'01234567-89ab-4cde-8123-0123456789ab',classId:'class',examId:'paper',opensAt:'2026-12-20T12:00Z',closesAt:'2026-12-20T13:00Z'};
describe('assignment request recovery',()=>{
 it('binds pending intent to teacher and exact times and strips other fields',()=>{
   expect(readAssignmentIntent(JSON.stringify({...intent,unknown:'data'}),'teacher')).toEqual(intent);
   expect(readAssignmentIntent(JSON.stringify(intent),'other')).toBeNull();
   expect(assignmentIntentKey('teacher')).not.toBe(assignmentIntentKey('other'));
 });
 it('refuses corrupted identifiers, rollover dates and reversed window',()=>{
   for(const patch of [{requestId:'bad'},{examId:''},{opensAt:'2026-02-30T08:00Z'},{closesAt:'2026-12-20T11:00Z'}])expect(readAssignmentIntent(JSON.stringify({...intent,...patch}),'teacher')).toBeNull();
 });
 it('preserves the exact source and roster confirmation for retries, and accepts old pending intents for recovery',()=>{
   const confirmed={...intent,sourceRevision:'a'.repeat(64),rosterRevision:'b'.repeat(64)};
   expect(readAssignmentIntent(JSON.stringify(confirmed),'teacher')).toEqual(confirmed);
   for(const patch of [{sourceRevision:undefined},{rosterRevision:'bad'},{sourceRevision:null}])
     expect(readAssignmentIntent(JSON.stringify({...confirmed,...patch}),'teacher')).toBeNull();
   expect(readAssignmentIntent(JSON.stringify(intent),'teacher')).toEqual(intent);
   for(const code of ['ASSIGNMENT_SOURCE_CHANGED','ASSIGNMENT_ROSTER_CHANGED','ASSIGNMENT_CONFIRMATION_REQUIRED'])expect(definiteAssignmentRefusal(code)).toBe(true);
 });
 it('retains uncertain, identity-changed and conflicting requests',()=>{
   expect(definiteAssignmentRefusal('CLASSROOM_PROCTORING_UNSUPPORTED')).toBe(true);
   for(const code of [undefined,'ATTEMPT_IDENTITY_CHANGED','ASSIGNMENT_REQUEST_CHANGED','CLASS_ACCESS_DENIED'])expect(definiteAssignmentRefusal(code)).toBe(false);
 });
});

it('accepts only the assignment receipt for the exact pending teacher request',async()=>{
  const {matchesAssignmentReceipt}=await import('./assignmentIntent');
  const {createHash}=await import('node:crypto');
  const id='assignment-'+createHash('sha256').update(JSON.stringify(['qa-assignment-v1',intent.actorId,intent.requestId])).digest('hex');
  const receipt={actorId:intent.actorId,requestId:intent.requestId,classId:intent.classId,examId:intent.examId,opensAt:new Date(intent.opensAt).toISOString(),closesAt:new Date(intent.closesAt).toISOString()};
  const reply={success:true,id,receipt};
  expect(await matchesAssignmentReceipt(reply,intent)).toBe(true);
  expect(await matchesAssignmentReceipt({...reply,id:'assignment-'+'f'.repeat(64)},intent)).toBe(false);
  expect(await matchesAssignmentReceipt({success:true,id},intent)).toBe(false);
  for(const patch of [{actorId:'other'},{requestId:'other'},{classId:'other'},{examId:'other'},{opensAt:intent.closesAt},{closesAt:'bad'}]){
    expect(await matchesAssignmentReceipt({...reply,receipt:{...receipt,...patch}},intent)).toBe(false);
  }
});
