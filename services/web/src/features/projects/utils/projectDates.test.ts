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

  it('[PRY-01] a day before today is past; today is not', () => {
    const now = new Date(2026, 6, 10, 15);
    expect(isPastDay(new Date(2026, 6, 9), now)).toBe(true);
    expect(isPastDay(new Date(2026, 6, 10), now)).toBe(false);
    expect(isPastDay(null, now)).toBe(false);
    expect(daysSince(new Date(2026, 5, 1), now)).toBe(39);
  });
});
