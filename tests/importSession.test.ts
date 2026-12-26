import {describe,expect,it} from 'vitest';
import {createImportSession} from '../src/utils/importSession';

describe('document import operation',()=>{
  it('cancels an older import without allowing its late completion to finish the new one',()=>{
    const session=createImportSession();
    const old=session.start();
    expect(old.isCurrent()).toBe(true);
    session.cancel();
    expect(old.signal.aborted).toBe(true);
    const next=session.start();
    expect(old.isCurrent()).toBe(false);
    expect(old.finish()).toBe(false);
    expect(next.isCurrent()).toBe(true);
    expect(next.finish()).toBe(true);
    expect(next.isCurrent()).toBe(false);
  });
  it('invalidates any active operation when another begins or the editor leaves',()=>{
    const session=createImportSession(),first=session.start(),second=session.start();
    expect(first.signal.aborted).toBe(true);
    expect(first.isCurrent()).toBe(false);
    expect(second.isCurrent()).toBe(true);
    session.cancel();
    expect(second.signal.aborted).toBe(true);
    expect(second.finish()).toBe(false);
    expect(session.active()).toBe(false);
  });
});
