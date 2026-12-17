import { describe, expect, it } from 'vitest';
import { examScheduleError, fromLocalDateTime, toLocalDateTime } from '../src/utils/examSettings';

describe('Exam schedule input', () => {
  it('round-trips an instant through local wall-clock time without applying the offset twice', () => {
    const local = '2026-12-17T14:30';
    const iso = new Date(2026, 11, 17, 14, 30).toISOString();
    expect(fromLocalDateTime(local)).toBe(iso);
    expect(toLocalDateTime(iso)).toBe(local);
  });
  it('handles omitted and one-sided schedules, including explicit timezone offsets', () => {
    expect(toLocalDateTime(undefined)).toBe('');
    expect(toLocalDateTime('invalid')).toBe('');
    expect(fromLocalDateTime('')).toBeUndefined();
    expect(examScheduleError(undefined)).toBeNull();
    expect(examScheduleError({ startTime: '2026-12-17T14:30:00+07:00' })).toBeNull();
    expect(examScheduleError({ endTime: '2026-12-17T08:00:00Z' })).toBeNull();
  });
  it('rejects invalid, timezone-less, equal or reversed bounds', () => {
    for (const settings of [null, [], {startTime:5}, {startTime:'invalid'}, {startTime:'2026-12-17T14:30'}, {startTime:'2026-12-17T07:30Z',endTime:'2026-12-17T14:30+07:00'}, {startTime:'2026-12-17T08:00Z',endTime:'2026-12-17T07:30Z'}]) {
      expect(examScheduleError(settings)).not.toBeNull();
    }
    expect(examScheduleError({startTime:'2026-12-17T07:30Z',endTime:'2026-12-17T15:00+07:00'})).toBeNull();
  });
});
