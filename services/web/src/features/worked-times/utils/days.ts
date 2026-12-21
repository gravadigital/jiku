import { addDays, dayIn, weekdayOf } from '@/shared/utils/team-time-zone';
import { formatShortHours } from './formatMinutes';

/** The load window (HOR-03, DEC-07): the team's current day and the 10 before it. */
export const LOAD_WINDOW_DAYS = 10;

/** The team's current day (HOR-08, requirement 708): the default day of «Carga de horas». */
export const teamToday = (timeZone: string, now: Date = new Date()): string => dayIn(now, timeZone);

/**
 * The 11 days of the load window, oldest first (HOR-08): the team's current day and the 10 before
 * it, weekends included. «Today» is the one of the team time zone, never the browser's.
 */
export const getWindowDates = (timeZone: string, now: Date = new Date()): string[] => {
  const today = teamToday(timeZone, now);
  return Array.from({ length: LOAD_WINDOW_DAYS + 1 }, (_, i) =>
    addDays(today, i - LOAD_WINDOW_DAYS)
  );
};

/** Saturday and Sunday are not working days (DEC-36): they never fall short. */
export const isWorkingDay = (date: string): boolean => {
  const weekday = weekdayOf(date);
  return weekday !== 0 && weekday !== 6;
};

export type DayState = 'ok' | 'falta' | 'finde';

export interface DayStatus {
  readonly state: DayState;
  /** Minutes the working day lacks to reach the minimum; 0 when it does not lack any. */
  readonly missingMinutes: number;
  /** «Completo», «Faltan 2h 30m», «No laborable». */
  readonly label: string;
}

/**
 * The state of a day of the selector (HOR-09, DEC-35, DEC-36): a weekend day is «No laborable»
 * whatever it has; a working day is «Completo» when worked plus absence minutes reach
 * `minimumMinutes` («horas por día» × 60), otherwise «Faltan {X}» (today and an empty day included).
 */
export const dayStatus = (date: string, minutes: number, minimumMinutes: number): DayStatus => {
  if (!isWorkingDay(date)) return { state: 'finde', missingMinutes: 0, label: 'No laborable' };
  if (minutes >= minimumMinutes) return { state: 'ok', missingMinutes: 0, label: 'Completo' };
  const missingMinutes = minimumMinutes - minutes;
  return { state: 'falta', missingMinutes, label: `Faltan ${formatShortHours(missingMinutes)}` };
};

const SHORT_WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «vie 23»: a `YYYY-MM-DD` as the short label of the alert and of the form's title. */
export const shortDayLabel = (date: string): string =>
  `${SHORT_WEEKDAYS[weekdayOf(date)]} ${Number(date.slice(8, 10))}`;

export interface MissingDay {
  readonly date: string;
  readonly missingMinutes: number;
}

/** The working days of `dates` below the minimum, in the order given (HOR-21). */
export const missingDays = (
  dates: readonly string[],
  dailyMinutes: Record<string, number>,
  minimumMinutes: number
): MissingDay[] =>
  dates
    .map((date) => ({ date, status: dayStatus(date, dailyMinutes[date] ?? 0, minimumMinutes) }))
    .filter(({ status }) => status.state === 'falta')
    .map(({ date, status }) => ({ date, missingMinutes: status.missingMinutes }));
