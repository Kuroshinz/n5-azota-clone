import { describe, expect, it } from 'vitest';
import { createExamClock } from '../src/utils/examClock';
import { secondsLeft } from '../src/utils/attemptDraft';

describe('server anchored exam clock',()=>{
  it('does not auto-expire or extend when local wall clock jumps during an attempt',()=>{
    let wall=500_000, elapsed=100;
    const clock=createExamClock(()=>elapsed,()=>wall);
    expect(clock.now()).toBe(wall);
    expect(clock.sync(1_000_000)).toBe(true);
    const deadline=1_060_000;
    wall+=86_400_000;elapsed+=2000;
    expect(secondsLeft(deadline,clock.now())).toBe(58);
    wall-=172_800_000;elapsed+=3000;
    expect(secondsLeft(deadline,clock.now())).toBe(55);
    elapsed+=55_000;
    expect(secondsLeft(deadline,clock.now())).toBe(0);
  });
  it('does not rewind elapsed time after a delayed or stale verified response',()=>{
    let mono=100;
    const clock=createExamClock(()=>mono,()=>1_000_000);
    clock.sync(10_000);
    mono=4_100;
    expect(clock.now()).toBe(14_000);
    // This response was stamped three seconds before delivery.
    expect(clock.sync(11_000)).toBe(true);
    expect(clock.now()).toBe(14_000);
    expect(secondsLeft(20_000,clock.now())).toBe(6);
    mono+=1000;
    expect(clock.now()).toBe(15_000);
    // A newer verified sample may advance the estimate after sleep.
    expect(clock.sync(19_000)).toBe(true);
    expect(clock.now()).toBe(19_000);
  });
  it('resynchronizes from verified server time without changing original deadline',()=>{
    let mono=100;
    const clock=createExamClock(()=>mono,()=>999);
    clock.sync(1000);mono=200;
    expect(clock.now()).toBe(1100);
    expect(clock.sync(NaN)).toBe(false);
    expect(clock.sync('99999')).toBe(false);
    expect(clock.now()).toBe(1100);
    // Device slept or monotonic clock paused, but the server advanced.
    expect(clock.sync(7000)).toBe(true);
    expect(secondsLeft(6000,clock.now())).toBe(0);
  });
});
