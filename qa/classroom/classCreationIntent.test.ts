import {describe,expect,it} from 'vitest';
import {classCreationKey,readClassCreationIntent,matchesClassCreationReceipt} from './classCreationIntent';
import {createHash} from 'node:crypto';
const intent={actorId:'teacher',requestId:'12345678-1234-4234-8234-123456789abc',name:'Lớp 11A1'};
const id='class-'+createHash('sha256').update(JSON.stringify(['qa-class-v1',intent.actorId,intent.requestId])).digest('hex');
describe('class creation intent',()=>{
 it('keeps exact actor-bound input and rejects corrupt or foreign intent',()=>{
  expect(classCreationKey(intent.actorId)).toContain(intent.actorId);
  expect(readClassCreationIntent(JSON.stringify(intent),intent.actorId)).toEqual(intent);
  for(const change of [{actorId:'other'},{requestId:'bad'},{name:''},{name:' x '},{name:'x'.repeat(121)}])expect(readClassCreationIntent(JSON.stringify({...intent,...change}),intent.actorId)).toBeNull();
 });
 it('requires exact owner, request, normalized name and independently derived class id',async()=>{
  const receipt={success:true,id,receipt:intent};expect(await matchesClassCreationReceipt(receipt,intent)).toBe(true);
  for(const change of [{actorId:'other'},{requestId:'other'},{name:'other'}])expect(await matchesClassCreationReceipt({...receipt,receipt:{...intent,...change}},intent)).toBe(false);
  expect(await matchesClassCreationReceipt({...receipt,id:'foreign'},intent)).toBe(false);
 });
});
