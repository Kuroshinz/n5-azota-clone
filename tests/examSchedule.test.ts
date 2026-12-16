import { it, expect } from 'vitest';
import { DEFAULT_EXAM_SETTINGS } from '../src/types/exam';
import { periodOf, nextEvent } from '../src/utils/examSchedule';

const settings = { ...DEFAULT_EXAM_SETTINGS, password: 'test', startTime: '2026-12-16T08:00:00+07:00', endTime: '2026-12-16T09:00:00+07:00' };
const start = Date.parse(settings.startTime);
const end = Date.parse(settings.endTime);

it('matches exam access at both boundaries even with a PIN', () => {
  expect(periodOf(settings, start - 1)).toBe('upcoming');
  expect(periodOf(settings, start)).toBe('open');
  expect(periodOf(settings, end)).toBe('open');
  expect(periodOf(settings, end + 1)).toBe('ended');
});
it('orders by the next change and leaves unscheduled or closed exams last', () => {
  expect(nextEvent(settings, start - 1)).toBe(start);
  expect(nextEvent(settings, start)).toBe(end);
  expect(nextEvent(settings, end + 1)).toBe(Infinity);
  expect(nextEvent(undefined, start)).toBe(Infinity);
  expect(nextEvent({ ...settings, endTime: 'bad' }, start)).toBe(Infinity);
});
