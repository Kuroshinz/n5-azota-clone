import type { ExamSettings } from '../types/exam';
import { validateExamAccess } from './examSettings';

export const periods = { all: 'Tất cả', open: 'Đang mở', upcoming: 'Sắp mở', ended: 'Đã kết thúc' };
export type Period = keyof typeof periods;

export function periodOf(settings: ExamSettings | undefined, now: number): Exclude<Period, 'all'> {
  const { reason } = validateExamAccess(settings, settings?.password, new Date(now));
  return reason === 'not_started' ? 'upcoming' : reason === 'ended' ? 'ended' : 'open';
}

export function nextEvent(settings: ExamSettings | undefined, now: number) {
  const period = periodOf(settings, now);
  const time = period === 'upcoming' ? settings?.startTime : period === 'open' ? settings?.endTime : null;
  return time && Number.isFinite(Date.parse(time)) ? Date.parse(time) : Infinity;
}
