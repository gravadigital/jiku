import { describe, expect, it } from 'vitest';
import { daysSince, formatProjectDay, isPastDay } from './projectDates';

describe('projectDates', () => {
  it('[PRY-01] formats in the local zone, the one the project form writes in (local midnight)', () => {
    // The form writes the day picked at local midnight: whatever the zone, it reads back as that day.
    expect(formatProjectDay(new Date(2026, 2, 5).toISOString())).toBe('05/03/2026');
    expect(formatProjectDay(new Date(2026, 11, 31))).toBe('31/12/2026');
  });

  it('[PRY-01] without a date, or with an invalid one, a dash', () => {
    expect(formatProjectDay(null)).toBe('—');
    expect(formatProjectDay('')).toBe('—');
    expect(formatProjectDay('no-date')).toBe('—');
  });

  it('[PRY-01] [DEC-31] a day before the team\'s today is past; today is not', () => {
    const tz = 'America/Argentina/Buenos_Aires';
    const now = new Date('2026-07-10T18:00:00Z'); // 15:00 in Buenos Aires
    expect(isPastDay('2026-07-09T03:00:00Z', tz, now)).toBe(true);
    expect(isPastDay('2026-07-10T03:00:00Z', tz, now)).toBe(false);
    expect(isPastDay(null, tz, now)).toBe(false);
    expect(daysSince('2026-06-01T03:00:00Z', tz, now)).toBe(39);
  });

  it('[PRY-01] [DEC-31] a project that closes today is not overdue at 22:00 of the team, already the next day in UTC', () => {
    const tz = 'America/Argentina/Buenos_Aires';
    const now = new Date('2026-12-22T01:00:00Z'); // 21/12 22:00 in Buenos Aires
    expect(isPastDay('2026-12-21T03:00:00Z', tz, now)).toBe(false);
  });
});
