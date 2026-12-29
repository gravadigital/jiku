import { addDays, dayIn, weekdayOf } from '@/shared/utils/team-time-zone';

/**
 * The periods of «Reporte de horas» (HOR-16, #708, DEC-31): «Esta semana» (Monday to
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

const SHORT_WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function parts(day: string): { y: number; m: number; d: number; weekday: string } {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d, weekday: SHORT_WEEKDAYS[weekdayOf(day)] };
}

/**
 * The period of the report as its header says it (requirement 134): «lun 19 al dom 25 de octubre
 * 2026», naming both months or years when the period crosses them.
 */
export function formatPeriod(dateFrom: string, dateTo: string): string {
  const from = parts(dateFrom);
  const to = parts(dateTo);
  const end = `${to.weekday} ${to.d} de ${MONTHS[to.m - 1]} ${to.y}`;
  if (from.y !== to.y)
    return `${from.weekday} ${from.d} de ${MONTHS[from.m - 1]} ${from.y} al ${end}`;
  if (from.m !== to.m) return `${from.weekday} ${from.d} de ${MONTHS[from.m - 1]} al ${end}`;
  return `${from.weekday} ${from.d} al ${end}`;
}
