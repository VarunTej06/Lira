import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, inWindow, previousWorkingDay, utcToday } from './entry-days';

describe('stand-up note days', () => {
  it('previousWorkingDay looks back to Friday from Monday and from a weekend, and to the day before otherwise', () => {
    expect(previousWorkingDay('2026-12-07')).toBe('2026-12-04'); // Monday to Friday
    expect(previousWorkingDay('2026-12-06')).toBe('2026-12-04'); // Sunday
    expect(previousWorkingDay('2026-12-05')).toBe('2026-12-04'); // Saturday
    expect(previousWorkingDay('2026-12-09')).toBe('2026-12-08'); // Wednesday
    expect(previousWorkingDay('2027-01-01')).toBe('2026-12-31'); // across a year
  });

  it('addDays and daysBetween count whole days across month ends and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30);
    expect(daysBetween('2026-12-05', '2026-12-01')).toBe(-4);
  });

  it('inWindow accepts the server date and one day either side, and refuses a day further out (edge case: the day after tomorrow)', () => {
    const now = new Date('2026-12-10T23:30:00Z');
    expect(utcToday(now)).toBe('2026-12-10');
    for (const day of ['2026-12-09', '2026-12-10', '2026-12-11']) expect(inWindow(day, now), day).toBe(true);
    for (const day of ['2026-12-08', '2026-12-12', '2025-12-10']) expect(inWindow(day, now), day).toBe(false);
  });
});
