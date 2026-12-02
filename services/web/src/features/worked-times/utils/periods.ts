import { addDays, dayIn, weekdayOf } from '@/shared/utils/team-time-zone';

/**
 * The periods of «Visualización de Horas» (HOR-16, #708, DEC-31): «Esta semana» (Monday to
 * Sunday), «Semana pasada», «Este mes» and «Mes pasado», counted from the team's current day in the
 * team time zone, never from the browser's date. Days are `YYYY-MM-DD`.
 */
export type Period = 'this-week' | 'last-week' | 'this-month' | 'last-month';

export interface DateRange {
  dateFrom: string;
  dateTo: string;
}

function weekOf(day: string): DateRange {
  const weekday = weekdayOf(day);
  const monday = addDays(day, weekday === 0 ? -6 : 1 - weekday);
  return { dateFrom: monday, dateTo: addDays(monday, 6) };
}

function monthOf(year: number, month: number): DateRange {
  // `month` is 1-based; day 0 of the next month is the last day of this one.
  const first = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { dateFrom: first, dateTo: last };
}

export function periodRange(period: Period, timeZone: string, now: Date = new Date()): DateRange {
  const today = dayIn(now, timeZone);
  const [year, month] = today.split('-').map(Number);
  switch (period) {
    case 'this-week':
      return weekOf(today);
    case 'last-week':
      return weekOf(addDays(today, -7));
    case 'this-month':
      return monthOf(year, month);
    case 'last-month':
      return monthOf(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1);
  }
}
