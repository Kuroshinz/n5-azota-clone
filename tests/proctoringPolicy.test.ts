import { describe, it, expect } from 'vitest';
import { countedViolation, shouldCollectExam } from '../src/proctoring/violationPolicy';
import type { ProctoringEvent, ProctoringReport } from '../src/types/proctoring';
const event = (type: ProctoringEvent['type']): ProctoringEvent => ({ type, timestamp: 1 });
const report = (outScreenCount: number, fullscreenExitCount: number): ProctoringReport => ({ outScreenCount, fullscreenExitCount, totalOutDurationSeconds: 0, events: [] });
describe('automatic collection uses recorded counts, not a guessed next count', () => {
  it('waits until actual combined threshold, irrespective of event type', () => {
    expect(shouldCollectExam(event('out_screen'), report(1,0),2)).toBe(false);
    expect(shouldCollectExam(event('fullscreen_exit'), report(1,1),2)).toBe(true);
    expect(shouldCollectExam(event('out_screen'), report(3,0),2)).toBe(true);
  });
  it('never collects on inactivity or unlimited threshold', () => {
    expect(countedViolation(event('inactivity'))).toBe(false);
    expect(shouldCollectExam(event('inactivity'),report(2,0),2)).toBe(false);
    expect(shouldCollectExam(event('out_screen'),report(2,1),0)).toBe(false);
    expect(shouldCollectExam(event('out_screen'),report(2,1),NaN)).toBe(false);
  });
});
