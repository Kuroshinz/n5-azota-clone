import {describe,it,expect} from 'vitest';
import {confirmedReceiptKey,readConfirmedReceipt,storeConfirmedReceipt} from '../src/utils/confirmedAttemptReceipt';
const index='zenox:attempt:index:1:'+'a'.repeat(64);
const receipt={attemptId:'12345678-1234-1234-1234-123456789abc',examVersion:'b'.repeat(64),attemptToken:'1234567890123.1234567890123.'+'c'.repeat(64),submissionId:'sub-'+'d'.repeat(64)};
describe('confirmed exam receipt',()=>{
  it('stores only signed proof and official ID; not answers or identity',()=>{
    const map=new Map<string,string>();
    const storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value)}};
    expect(storeConfirmedReceipt(storage,index,{...receipt,...{answers:{1:'A'},studentName:'Fixture'}})).toBe(true);
    expect(JSON.parse(map.get(confirmedReceiptKey(index))!)).toEqual(receipt);
    expect(readConfirmedReceipt(map.get(confirmedReceiptKey(index))!)).toEqual(receipt);
    expect(storeConfirmedReceipt(storage,index,receipt)).toBe(true);
    expect(storeConfirmedReceipt(storage,index,{...receipt,submissionId:'sub-'+'e'.repeat(64)})).toBe(false);
    expect(readConfirmedReceipt(map.get(confirmedReceiptKey(index))!)).toEqual(receipt);
    expect(confirmedReceiptKey(index)).not.toBe(confirmedReceiptKey(index.replace(/a+$/,'b'.repeat(64))));
  });
  it('fails closed on invalid data, occupied or unavailable storage',()=>{
    expect(readConfirmedReceipt('bad')).toBeNull();
    expect(readConfirmedReceipt(JSON.stringify({...receipt,attemptToken:'x'}))).toBeNull();
    expect(readConfirmedReceipt(JSON.stringify({...receipt,submissionId:'bad'}))).toBeNull();
    expect(storeConfirmedReceipt({getItem:()=>'{broken',setItem:()=>{throw new Error('must not write')}},index,receipt)).toBe(false);
    expect(storeConfirmedReceipt({getItem:()=>null,setItem:()=>{throw new Error('quota')}},index,receipt)).toBe(false);
    expect(()=>confirmedReceiptKey('invalid')).toThrow();
  });
});
