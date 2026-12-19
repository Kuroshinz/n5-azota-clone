import { afterEach, describe, expect, it, vi } from 'vitest';

// Minimal React hook lifecycle harness for the node-only Vitest environment.
// The real ProctoringSensor receives real EventTarget events; browser regression
// is separate in scripts/qa-proctoring-lifecycle.cjs.
const h = vi.hoisted(() => {
  type Slot = { value?: any; deps?: unknown[]; cleanup?: () => void };
  let slots: Slot[] = [], cursor = 0;
  let effects: (() => void)[] = [];
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((v,i)=>Object.is(v,b[i]));
  const slot = () => slots[cursor++] ?? (slots[cursor-1] = {});
  return {
    render<T>(fn: () => T): T { cursor = 0; const value = fn(); effects.splice(0).forEach(f=>f()); return value; },
    dispose() { slots.forEach(s=>s.cleanup?.()); slots=[]; effects=[]; },
    useRef<T>(value: T) { const s=slot(); return s.value ?? (s.value={current:value}); },
    useState<T>(value: T) { const s=slot(); if (!('value' in s)) s.value=value; return [s.value,(next:T)=>{s.value=typeof next==='function'?(next as Function)(s.value):next;}]; },
    useCallback<T>(value:T,deps:unknown[]) { const s=slot(); if (!same(s.deps,deps)) {s.value=value;s.deps=deps;}return s.value; },
    useEffect(effect:()=>void|(()=>void),deps?:unknown[]) { const s=slot(); if (!same(s.deps,deps)) {effects.push(()=>{s.cleanup?.();s.cleanup=effect()||undefined;s.deps=deps;});} },
  };
});
vi.mock('react',()=>h);
import { useProctoring } from '../src/hooks/useProctoring';

afterEach(()=>{h.dispose();vi.unstubAllGlobals();vi.useRealTimers();});

describe('proctoring hook lifecycle',()=>{
  it('retains sensor counters across callback changes and sends fresh report to latest handler',()=>{
    vi.useFakeTimers();
    const win=new EventTarget() as unknown as Window;
    const doc=Object.assign(new EventTarget(),{fullscreenElement:null,visibilityState:'visible'}) as unknown as Document;
    vi.stubGlobal('window',win);vi.stubGlobal('document',doc);
    const first=vi.fn(),second=vi.fn();
    const render=(onViolation:typeof first)=>h.render(()=>useProctoring({targetWindow:win,targetDocument:doc,onViolation,inactivityTimeoutMs:10000}));
    render(first);
    win.dispatchEvent(new Event('blur'));win.dispatchEvent(new Event('focus'));
    expect(first).toHaveBeenCalledTimes(1);
    const afterRender=render(second);
    expect(afterRender.getReport().outScreenCount).toBe(1);
    vi.advanceTimersByTime(1000);
    win.dispatchEvent(new Event('blur'));win.dispatchEvent(new Event('focus'));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(expect.objectContaining({type:'out_screen'}),expect.objectContaining({outScreenCount:2}));
    const final=render(second);
    expect(final.getReport().events.filter(e=>e.type==='out_screen')).toHaveLength(2);
    h.dispose();win.dispatchEvent(new Event('blur'));vi.advanceTimersByTime(10000);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
