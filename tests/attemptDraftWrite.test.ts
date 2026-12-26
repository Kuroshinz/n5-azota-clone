import {describe,it,expect,vi} from 'vitest';
import {captureDraftStorage,writeAttemptDraft,clearAttemptDraft} from '@/utils/attemptDraft';
const key='draft',index='index';
function fixture(){
  const values=new Map([[key,'original'],[index,key]]);
  let failIndex=false;
  const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{
    if(k===index&&failIndex)throw Error('quota');
    values.set(k,v);
  },removeItem:(k:string)=>{values.delete(k);}};
  return {values,storage,fail:(value:boolean)=>{failIndex=value;}};
}
describe('compare-and-write public attempt draft',()=>{
 it('refuses changed/deleted raw bytes or index without modifying either',()=>{
  for(const mutate of [(m:Map<string,string>)=>m.set(key,'different'),(m:Map<string,string>)=>m.delete(key),(m:Map<string,string>)=>m.set(index,'other')]){
   const {storage,values}=fixture(),before=captureDraftStorage(storage,key,index);
   mutate(values);const external=Array.from(values);
   expect(writeAttemptDraft(storage,key,index,before,'my answer').kind).toBe('conflict');
   expect(clearAttemptDraft(storage,key,index,before)).toBe(false);
   expect(Array.from(values)).toEqual(external);
  }
 });
 it('tracks a partial write so retry preserves the latest successfully stored raw',()=>{
  const {storage,fail,values}=fixture();values.delete(index);
  const before=captureDraftStorage(storage,key,index);
  fail(true);
  const result=writeAttemptDraft(storage,key,index,before,'new');
  expect(result).toEqual({kind:'unavailable',snapshot:{raw:'new',index:null}});
  expect(values.get(key)).toBe('new');
  fail(false);
  const retry=writeAttemptDraft(storage,key,index,result.snapshot,'newer');
  expect(retry).toEqual({kind:'saved',snapshot:{raw:'newer',index:key}});
  expect(clearAttemptDraft(storage,key,index,retry.snapshot)).toBe(true);
  expect(values.size).toBe(0);
 });
 it('avoids rewriting identical bytes while still detecting conflicting storage',()=>{
  const {storage,values}=fixture();const write=vi.spyOn(storage,'setItem');
  const before=captureDraftStorage(storage,key,index);
  expect(writeAttemptDraft(storage,key,index,before,'original')).toEqual({kind:'saved',snapshot:before});
  expect(write).not.toHaveBeenCalled();
  values.set(index,'changed');
  expect(writeAttemptDraft(storage,key,index,before,'original').kind).toBe('conflict');
  expect(write).not.toHaveBeenCalled();
 });
 it('successful grade cannot erase externally changed data after submission began',()=>{
  const {storage,values}=fixture();
  const pending=writeAttemptDraft(storage,key,index,captureDraftStorage(storage,key,index),'pending');
  values.set(key,'later attempt');
  expect(clearAttemptDraft(storage,key,index,pending.snapshot)).toBe(false);
  expect(values.get(key)).toBe('later attempt');expect(values.get(index)).toBe(key);
 });
});
