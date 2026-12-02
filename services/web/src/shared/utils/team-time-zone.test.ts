import { describe, expect, it } from 'vitest';
import { calendarDayIn, isValidTimeZone, mondayOfWeekIn } from './team-time-zone';

const BA = 'America/Argentina/Buenos_Aires';

describe('the current week in the team time zone (#704)', () => {
  it('[ASG-08] the Monday is the one of the team time zone, not of UTC nor of the browser', () => {
    // Sunday 22:00 in Buenos Aires = Monday 01:00 UTC.
    expect(mondayOfWeekIn(new Date('2026-12-07T01:00:00Z'), BA)).toBe('2026-11-30');
    expect(mondayOfWeekIn(new Date('2026-12-07T01:00:00Z'), 'UTC')).toBe('2026-12-07');
    expect(mondayOfWeekIn(new Date('2026-12-07T03:30:00Z'), BA)).toBe('2026-12-07');
    expect(mondayOfWeekIn(new Date('2027-01-03T12:00:00Z'), BA)).toBe('2026-12-28');
  });

  it('[ASG-08] the weekday is the one of the team time zone', () => {
    expect(calendarDayIn(new Date('2026-12-07T01:00:00Z'), BA).weekday).toBe(0);
    expect(calendarDayIn(new Date('2026-12-07T01:00:00Z'), 'UTC').weekday).toBe(1);
  });

  it('[ASG-E10] knows a valid zone from an invalid one', () => {
    expect(isValidTimeZone(BA)).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    // A UTC offset is not a zone name, although the runtime would format with it.
    expect(isValidTimeZone('-03:00')).toBe(false);
    expect(isValidTimeZone('+05:30')).toBe(false);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Etc/GMT+3')).toBe(true);
  });
});
