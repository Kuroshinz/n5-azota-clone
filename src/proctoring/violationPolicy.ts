import type { ProctoringEvent, ProctoringReport } from '../types/proctoring';

/** Inactivity is advisory telemetry, not a tab-switch/fullscreen violation. */
export function countedViolation(event: ProctoringEvent): boolean {
  return event.type === 'out_screen' || event.type === 'fullscreen_exit';
}

export function shouldCollectExam(event: ProctoringEvent, report: ProctoringReport, limit: number): boolean {
  return countedViolation(event) && Number.isInteger(limit) && limit > 0 &&
    report.outScreenCount + report.fullscreenExitCount >= limit;
}
