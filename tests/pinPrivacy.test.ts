import { describe, expect, it, vi } from 'vitest';
import { submissionCode } from '../src/utils/submissionCode';
import { protect, visibleSettings, issue, admits, safeJSON, migratePin } from '../src/server/examPin';
const db = vi.hoisted(() => new Map<string,string>());
vi.mock('../src/server/prisma',()=>({
  isDatabaseConfigured:true,
  prisma:{exam:{
    findUnique:async ({where}:any)=>({settingsJson:db.get(where.id)}),
    updateMany:async ({where,data}:any)=>{
      if (db.get(where.id)!==where.settingsJson) return {count:0};
      db.set(where.id,data.settingsJson);
      return {count:1};
    }
  }}
}));

describe('Exam privacy',()=>{
  it('keeps short codes readable and consistent',()=>{
    const code = submissionCode('original-long-id-99123');
    expect(code).toMatch(/^[A-Z]{4}-[A-Z]{4}$/);
    expect(submissionCode('original-long-id-99123')).toBe(code);
    expect(submissionCode('other')).not.toBe(code);
  });
  it('migrates old PINs without leaking the hash or overwriting concurrent edits',async()=>{
    const raw=JSON.stringify({password:'test-pin',maxViolations:3});
    db.set('legacy',raw);
    const saved = await migratePin('legacy',raw);
    expect(db.get('legacy')).not.toContain('test-pin');
    expect(visibleSettings(saved)).toEqual({password:'••••••••',maxViolations:3});
    expect(safeJSON(raw)).not.toContain('test-pin');
    await expect(migratePin('legacy',raw)).rejects.toThrow();
    expect(await issue('legacy','test-pin')).toBeTruthy();
  });
  it('checks tickets against exam, expiry and current PIN, including clones',async()=>{
    const data=await protect('a',{password:'test-only'});
    db.set('a',JSON.stringify(data));
    expect(await issue('a','other')).toBeNull();
    const ticket=await issue('a','test-only');
    expect(await admits('a',ticket)).toBe(true);
    expect(await admits('a','bad')).toBe(false);
    const copy=await protect('b',visibleSettings(data),'a');
    db.set('b',JSON.stringify(copy));
    expect(await admits('b',ticket)).toBe(false);
    expect(await protect('a',{password:''})).toEqual(data);
    expect(await protect('a',{removePin:true})).toEqual({});
    vi.useFakeTimers();
    try { vi.setSystemTime(Date.now()+90000000); expect(await admits('a',ticket)).toBe(false); }
    finally {vi.useRealTimers();}
    db.set('a',JSON.stringify(await protect('a',{password:'updated'})));
    expect(await admits('a',ticket)).toBe(false);
  },15000);
});
