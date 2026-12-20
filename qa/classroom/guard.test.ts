import {describe,it,expect} from 'vitest';
import {classroomQaEnabled} from './guard';
const url='postgresql://qa:fake@127.0.0.1:55438/zenox_qa_classroom';
const good={ZENOX_QA_LOCAL_DB:'1',DATABASE_URL:url,ZENOX_CLASSROOM_QA_URL:url};
describe('Strict classroom disposable DB guard',()=>{
 it('accepts only the exact matching disposable localhost URL and explicit opt-in',()=>{
  expect(classroomQaEnabled(good)).toBe(true);
  for(const bad of [
   {...good,ZENOX_QA_LOCAL_DB:undefined},{...good,DATABASE_URL:undefined},{...good,DATABASE_URL:'postgresql://qa@remote.invalid:5432/main'},
   {...good,DIRECT_URL:'postgresql://qa@remote.invalid:5432/main'},{...good,SHADOW_DATABASE_URL:'postgresql://qa@remote.invalid:5432/main'},
  ])expect(classroomQaEnabled(bad)).toBe(false);
  for(const invalid of [url+'?schema=public',url+'#fragment',url.replace(':55438',':0'),url.replace('127.0.0.1','localhost'),url.replace('qa:fake@',''),url.replace('zenox_qa_classroom','zenox_qa_delete')]){
   expect(classroomQaEnabled({...good,DATABASE_URL:invalid,ZENOX_CLASSROOM_QA_URL:invalid})).toBe(false);
  }
 });
});
