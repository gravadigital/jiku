import joi from 'joi';
import { dayIn } from '../times/week';

/**
 * #798 · The start date and the estimated close of a project are calendar days (PRY-20, DEC-63).
 *
 * The columns stay `timestamptz` and the contracts keep their date-time format, so the day is stored
 * and answered as its UTC midnight; nobody converts it to a zone. Of a value with a time, the day is
 * the one it falls on in UTC.
 *
 * Pure: it reads neither the clock (the instant has a default only so a test can fix it) nor
 * `process.env` (the command passes the team's time zone from `getTimeZone()`).
 */

/** A date and time without an offset: JavaScript would read it in the zone of the server. */
const WITHOUT_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

function utcMidnight(instant: Date): Date {
  const day = new Date(instant);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

/** Accepts what `joi.date()` accepts and leaves the UTC midnight of its day. */
export const calendarDaySchema = joi.date().custom((value: Date, helpers) => {
  const { original } = helpers;
  return utcMidnight(typeof original === 'string' && WITHOUT_OFFSET.test(original) ? new Date(`${original}Z`) : value);
});

/** The team's current day (DEC-31): the start of a project created without one (PRY-08). */
export function teamToday(timeZone: string, now: Date = new Date()): Date {
  return new Date(`${dayIn(now, timeZone)}T00:00:00.000Z`);
}
