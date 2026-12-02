/**
 * The team's time zone, «zona horaria del equipo» (#704, #708, DEC-31): the zone in which every
 * «today» of the screens is counted — the current week of «Asignación de Tiempo» (ASG-08), the
 * day selector and periods of the hours screens (HOR-08, HOR-16), task deadlines (TAR-32) — the same
 * one api and core use. The server reads it from `JIKU_TIME_ZONE` (`src/lib/team-time-zone.ts`) and
 * gives it to the screens: the browser's own zone never decides which day is today.
 *
 * Pure functions: usable in the browser and on the server.
 */

/** The default «zona horaria del equipo», when `JIKU_TIME_ZONE` is unset or blank. */
export const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** `true` if `timeZone` is a time zone name the runtime knows (an IANA name). */
export function isValidTimeZone(timeZone: string): boolean {
  // A zone NAME (`Area/Location`, `UTC`, `Etc/GMT+3`): the runtime also accepts UTC offsets such
  // as `-03:00`, which are not a name, do not follow daylight saving time and older browsers reject.
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The calendar day of `instant` in `timeZone`, with its weekday (0 = Sunday). */
export function calendarDayIn(
  instant: Date,
  timeZone: string
): { year: number; month: number; day: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: WEEKDAYS.indexOf(get('weekday')),
  };
}

/** The Monday of the week `instant` falls in, in `timeZone`, as `YYYY-MM-DD`. */
export function mondayOfWeekIn(instant: Date, timeZone: string): string {
  const { year, month, day, weekday } = calendarDayIn(instant, timeZone);
  const diff = weekday === 0 ? -6 : 1 - weekday;
  return new Date(Date.UTC(year, month - 1, day + diff)).toISOString().slice(0, 10);
}

/**
 * The team's current day (requirement 708, DEC-31): the calendar day of `instant` in `timeZone`,
 * `YYYY-MM-DD`. Every screen that needs «today» (the day selector, the report periods, task
 * deadlines, the creation date of a new requirement) takes it from here, never from the browser.
 */
export function dayIn(instant: Date, timeZone: string): string {
  const { year, month, day } = calendarDayIn(instant, timeZone);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** `day` (`YYYY-MM-DD`) moved `days` calendar days. Calendar arithmetic: no zone can shift it. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** The weekday of `day` (`YYYY-MM-DD`), 0 = Sunday. */
export function weekdayOf(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}
