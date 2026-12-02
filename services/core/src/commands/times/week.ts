/**
 * The current week of the allocation grid, in the team's time zone (#704, DEC-29, ASG-07).
 *
 * The week is identified by its Monday, `YYYY-MM-DD`. Which week is "current" depends on the time
 * zone: Sunday 22:00 in Buenos Aires is already Monday 01:00 in UTC. The team's time zone is the
 * parameter «zona horaria del equipo» (`JIKU_TIME_ZONE`, read by `config.ts`); the web screen
 * computes the same week with the same zone.
 *
 * Pure: it takes the instant and the zone, and reads neither the clock nor `process.env`.
 */

/** The calendar day of `instant` in `timeZone`, with its weekday (0 = Sunday). */
export function calendarDayIn(instant: Date, timeZone: string): { year: number; month: number; day: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: weekdays.indexOf(get('weekday')),
  };
}

/** The Monday of the week `instant` falls in, in `timeZone`, as `YYYY-MM-DD`. */
export function mondayOfWeekIn(instant: Date, timeZone: string): string {
  const { year, month, day, weekday } = calendarDayIn(instant, timeZone);
  // Sunday goes back 6 days, not forward 1: the week runs Monday to Sunday.
  const diff = weekday === 0 ? -6 : 1 - weekday;
  // Calendar arithmetic on a UTC date: it has no time of day, so no zone can shift it.
  return new Date(Date.UTC(year, month - 1, day + diff)).toISOString().slice(0, 10);
}

/**
 * The team's current day (#708, DEC-31): the calendar day of `instant` in `timeZone`, `YYYY-MM-DD`.
 * Sunday 22:00 in Buenos Aires is still Sunday, although UTC is already Monday.
 */
export function dayIn(instant: Date, timeZone: string): string {
  const { year, month, day } = calendarDayIn(instant, timeZone);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** `true` if `timeZone` is a time zone name the runtime knows (an IANA name such as `America/Argentina/Buenos_Aires`). */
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
