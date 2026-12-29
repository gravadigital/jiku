import { describe, expect, it } from 'vitest';
import { getWindowDates } from './days';
import { joinDays, sidebarHours } from './sidebarHours';

// Friday 2026-10-23 at noon in Buenos Aires: the window goes from Tuesday 13 to Friday 23.
const FRIDAY = new Date('2026-10-23T15:00:00Z');
const TZ = 'America/Argentina/Buenos_Aires';
const WINDOW = getWindowDates(TZ, FRIDAY);

/** Every working day of the window complete, except what `overrides` says. */
function loads(overrides: Record<string, number>): Record<string, number> {
  const map: Record<string, number> = {};
  for (const day of WINDOW) map[day] = 360;
  return { ...map, ...overrides };
}

describe('sidebarHours', () => {
  it('[HOR-24] counts the working days before today that HOR-09 marks short, oldest first', () => {
    const hours = sidebarHours(
      WINDOW,
      loads({ '2026-10-19': 180, '2026-10-20': 0, '2026-10-21': 450, '2026-10-22': 240, '2026-10-23': 0 }),
      360
    );
    expect(hours.missingDays).toEqual(['2026-10-19', '2026-10-20', '2026-10-22']);
  });

  it('[HOR-24] today does not count until it ends, even when it is short (DEC-40)', () => {
    const hours = sidebarHours(WINDOW, loads({ '2026-10-23': 0 }), 360);
    expect(hours.missingDays).toEqual([]);
  });

  it('[HOR-24] a weekend day is never short (DEC-36), and absences count as HOR-09 adds them', () => {
    // 2026-10-17 and 18 are Saturday and Sunday, with nothing loaded.
    const hours = sidebarHours(WINDOW, loads({ '2026-10-17': 0, '2026-10-18': 0 }), 360);
    expect(hours.missingDays).toEqual([]);
  });

  it('[HOR-24] uses «horas por día» as the minimum (DEC-35)', () => {
    const hours = sidebarHours(WINDOW, loads({ '2026-10-19': 360 }), 480);
    expect(hours.missingDays).toContain('2026-10-19');
    expect(hours.missingDays).toHaveLength(8);
  });

  it('[HOR-26] today: worked plus absence minutes over «horas por día», short on a working day', () => {
    const hours = sidebarHours(WINDOW, loads({ '2026-10-23': 270 }), 360);
    expect(hours.today).toEqual({ minutes: 270, minimumMinutes: 360, state: 'short', ratio: 0.75 });
  });

  it('[HOR-26] today reaches «horas por día»: complete, and the bar never goes past full', () => {
    const hours = sidebarHours(WINDOW, loads({ '2026-10-23': 450 }), 360);
    expect(hours.today).toEqual({ minutes: 450, minimumMinutes: 360, state: 'complete', ratio: 1 });
  });

  it('[HOR-26] a Saturday or Sunday today is never short', () => {
    const saturday = getWindowDates(TZ, new Date('2026-10-24T15:00:00Z'));
    const hours = sidebarHours(saturday, {}, 360);
    expect(hours.today).toEqual({ minutes: 0, minimumMinutes: 360, state: 'weekend', ratio: 0 });
  });
});

describe('joinDays', () => {
  it('[HOR-25] separates with commas and «y» before the last', () => {
    expect(joinDays(['lun 19', 'mar 20', 'jue 22'])).toBe('lun 19, mar 20 y jue 22');
    expect(joinDays(['lun 19', 'mar 20'])).toBe('lun 19 y mar 20');
    expect(joinDays(['lun 19'])).toBe('lun 19');
    expect(joinDays([])).toBe('');
  });
});
