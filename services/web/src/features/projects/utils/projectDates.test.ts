import { afterEach, describe, expect, it, vi } from 'vitest';
import { daysSince, formatProjectDay, isPastDay, projectDay } from './projectDates';

/** Zones of the browser (or of the server that renders): west, at and east of UTC. */
const ZONES = ['Pacific/Pago_Pago', 'America/Argentina/Buenos_Aires', 'UTC', 'Asia/Tokyo', 'Pacific/Kiritimati'];
const TEAM = 'America/Argentina/Buenos_Aires';

describe('projectDates', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(ZONES)('[PRY-20] a project date is the same day in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    expect(formatProjectDay('2026-03-02T00:00:00.000Z')).toBe('02/03/2026');
    expect(formatProjectDay('2026-12-31')).toBe('31/12/2026');
    expect(formatProjectDay(new Date('2026-01-01T00:00:00.000Z'))).toBe('01/01/2026');
    expect(projectDay('2026-03-02T00:00:00.000Z')).toBe('2026-03-02');
  });

  it('[PRY-01] without a date, or with an invalid one, a dash', () => {
    expect(formatProjectDay(null)).toBe('—');
    expect(formatProjectDay('')).toBe('—');
    expect(formatProjectDay('no-date')).toBe('—');
    expect(projectDay(undefined)).toBeNull();
  });

  it.each(ZONES)('[PRY-01] [DEC-31] a day before the team\'s today is past; today is not (browser in %s)', (zone) => {
    vi.stubEnv('TZ', zone);
    const now = new Date('2026-07-10T18:00:00Z'); // 15:00 in Buenos Aires
    expect(isPastDay('2026-07-09T00:00:00.000Z', TEAM, now)).toBe(true);
    expect(isPastDay('2026-07-10T00:00:00.000Z', TEAM, now)).toBe(false);
    expect(isPastDay('2026-07-11T00:00:00.000Z', TEAM, now)).toBe(false);
    expect(isPastDay(null, TEAM, now)).toBe(false);
    expect(daysSince('2026-06-01T00:00:00.000Z', TEAM, now)).toBe(39);
    expect(daysSince('2026-07-09T00:00:00.000Z', TEAM, now)).toBe(1);
  });

  it('[PRY-01] [DEC-31] a project that closes today is not overdue at 22:00 of the team, already the next day in UTC', () => {
    const now = new Date('2026-12-22T01:00:00Z'); // 21/12 22:00 in Buenos Aires
    expect(isPastDay('2026-12-21T00:00:00.000Z', TEAM, now)).toBe(false);
    expect(isPastDay('2026-12-20T00:00:00.000Z', TEAM, now)).toBe(true);
  });

  it('[PRY-01] [DEC-31] with the team east of UTC, a project that closed yesterday is overdue from its midnight', () => {
    const now = new Date('2026-12-20T16:00:00Z'); // 21/12 01:00 in Tokyo
    expect(isPastDay('2026-12-20T00:00:00.000Z', 'Asia/Tokyo', now)).toBe(true);
    expect(isPastDay('2026-12-21T00:00:00.000Z', 'Asia/Tokyo', now)).toBe(false);
  });
});
