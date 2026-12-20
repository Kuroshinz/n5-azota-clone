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

describe('strict calendar scheduling',()=>{
  it.each(['2026-02-29T08:00Z','2026-02-30T08:00+07:00','2026-04-31T08:00Z','2026-12-20T24:00Z','2026-00-01T08:00Z','2026-13-01T08:00Z','2026-01-00T08:00Z','2026-12-20T08:60Z','2026-12-20T08:00:60Z'])('rejects impossible calendar or clock %s instead of rolling over',time=>{
    expect(examScheduleError({startTime:time})).not.toBeNull();
    expect(examScheduleError({endTime:time})).not.toBeNull();
  });
  it.each(['2024-02-29T08:00:00.123+07:00','2000-02-29T23:59Z','2026-04-30T23:59:59-05:30'])('accepts real calendar and explicit offsets %s',time=>{
    expect(examScheduleError({endTime:time})).toBeNull();
  });
  it('rejects non-leap century years without rejecting valid ones',()=>{
    expect(examScheduleError({startTime:'2100-02-29T08:00Z'})).not.toBeNull();
  });
});
