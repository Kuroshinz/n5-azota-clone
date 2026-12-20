import { describe, expect, it } from 'vitest';
import { draftKey, draftIndexKey, inspectDraftForStart, findDraftBackup, prepareDraftBackup, questionOrder } from '../src/utils/attemptDraft';
import type { Question } from '../src/types/exam';
const questions: Question[] = [{ id:1, type:'multiple_choice', rawText:'QA', content:'QA', score:10, options:[{key:'A',content:'A'},{key:'B',content:'B'}] }];
const valid = {attemptId:'12345678-1234-1234-1234-123456789abc',examVersion:'a'.repeat(64),deadline:100000,answers:{1:'A'},flags:[],order:questionOrder(questions),current:0,mode:'single'};
const now=50000;
async function fixture() {
  const identity='guest:QA';
  const key=await draftKey('qa',identity,false,questions), index=await draftIndexKey('qa',identity,false);
  const previous=await draftKey('qa',identity,false,[{...questions[0],content:'Old QA'}]);
  const entries=new Map<string,string>();
  const storage={getItem:(key:string)=>entries.get(key)??null};
  const inspect=()=>inspectDraftForStart(storage,key,index,questions,60,now);
  return {key,index,previous,entries,storage,inspect};
}
describe('protect draft from silent overwrite',()=>{
 it('distinguishes absent, resumable and damaged/expired existing drafts',async()=>{
   const {key,entries,inspect}=await fixture();
   expect(inspect()).toEqual({kind:'new'});
   const raw=JSON.stringify(valid);entries.set(key,raw);
   expect(inspect()).toMatchObject({kind:'resume',attempt:{saved:{answers:{1:'A'},attemptId:valid.attemptId}}});
   for(const invalid of ['', '{', JSON.stringify({...valid,deadline:now-86400001}),JSON.stringify({...valid,order:[]}),JSON.stringify({...valid,answers:{'01':'B'}})]){
     entries.set(key,invalid);expect(inspect()).toEqual({kind:'protected',reason:'unreadable'});expect(entries.get(key)).toBe(invalid);
   }
 });
 it('blocks old-version drafts even if the raw text is empty, and falls back to current key if index is missing',async()=>{
   const {key,index,previous,entries,storage,inspect}=await fixture();
   entries.set(index,previous);entries.set(previous,'');entries.set(key,JSON.stringify(valid));
   expect(inspect()).toEqual({kind:'protected',reason:'different-content'});
   expect(findDraftBackup(storage,index,key)).toBe('');
   entries.delete(previous);expect(findDraftBackup(storage,index,key)).toBe(entries.get(key));
   entries.delete(index);expect(findDraftBackup(storage,index,key)).toBe(entries.get(key));
   entries.delete(key);expect(findDraftBackup(storage,index,key)).toBeNull();
 });
 it('exports normal answer data without token, preserves exact raw text if damaged',()=>{
   const raw=JSON.stringify({...valid,attemptToken:'sensitive'});
   expect(prepareDraftBackup('qa',raw)).toEqual({kind:'answers',data:{examId:'qa',examVersion:valid.examVersion,attemptId:valid.attemptId,answers:{1:'A'}}});
   for(const damaged of ['','{broken',JSON.stringify({attemptId:valid.attemptId,answers:[]})])expect(prepareDraftBackup('qa',damaged)).toEqual({kind:'raw',raw:damaged});
 });
 it('does not read unrelated storage keys through a corrupt index',async()=>{
   const {key,index,entries,storage,inspect}=await fixture();
   entries.set(index,'unrelated');entries.set('unrelated','private QA data');
   expect(findDraftBackup(storage,index,key)).toBeNull();
   expect(inspect()).toEqual({kind:'new'});
 });
});
