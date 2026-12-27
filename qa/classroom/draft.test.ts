import {describe,expect,it,vi} from 'vitest';
import {inspectClassroomDraft,parseClassroomDraft,writeClassroomDraft,removeClassroomDraft} from './draft';
const version='a'.repeat(64);
const questions=[{id:1,type:'multiple_choice',options:[{key:'A'},{key:'B'}]},{id:2,type:'true_false',options:[],subItems:[{key:'a'}]}];
const raw=(answers:unknown,extra:object={})=>JSON.stringify({version,answers,...extra});
describe('Classroom local draft preservation',()=>{
 it('distinguishes missing draft from corrupt, mismatched version and invalid answer shape',()=>{
  expect(inspectClassroomDraft(null,version,questions)).toEqual({kind:'new'});
  for(const invalid of ['','{bad',raw({1:'A'},{version:'b'.repeat(64)}),raw({1:'Z'}),raw({3:'A'}),raw({2:{b:true}}),raw([]),raw({1:'A'},{pending:'yes'})]){
   expect(inspectClassroomDraft(invalid,version,questions)).toEqual({kind:'protected'});
  }
  expect(parseClassroomDraft('{bad')).toBeNull();
 });
 it('recovers valid answers and pending submission without mutation',()=>{
  expect(inspectClassroomDraft(raw({1:'A',2:{a:false}},{pending:true}),version,questions)).toEqual({kind:'resume',answers:{1:'A',2:{a:false}},pending:true});
 });
 it('does not overwrite or remove a value changed by another tab',()=>{
  const initial=raw({1:'A'}),newer=raw({1:'B'});
  const storage={getItem:vi.fn(()=>newer),setItem:vi.fn(),removeItem:vi.fn()};
  expect(writeClassroomDraft(storage,'key',initial,{version,answers:{1:'A'}})).toEqual({kind:'conflict'});
  expect(removeClassroomDraft(storage,'key',initial)).toBe(false);
  expect(storage.setItem).not.toHaveBeenCalled();expect(storage.removeItem).not.toHaveBeenCalled();
  expect(writeClassroomDraft(storage,'key',newer,{version,answers:{1:'B'},pending:true})).toEqual({kind:'saved',raw:raw({1:'B'},{pending:true})});
  expect(removeClassroomDraft(storage,'key',newer)).toBe(true);
 });
});
it('retains an oversized historical short answer exactly so the learner can correct it',()=>{
 const value='á'.repeat(2001),sheet=raw({1:value});
 expect(inspectClassroomDraft(sheet,version,[{id:1,type:'short_answer',options:[]}])).toEqual({kind:'resume',answers:{1:value},pending:false});
 expect(inspectClassroomDraft(raw({1:value},{pending:true}),version,[{id:1,type:'short_answer',options:[]}])).toEqual({kind:'resume',answers:{1:value},pending:true});
});
