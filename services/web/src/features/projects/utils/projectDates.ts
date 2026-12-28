import { dayIn } from '@/shared/utils/team-time-zone';

/**
 * The start date and the estimated close of a project are calendar days (PRY-20, DEC-63): the api
 * answers each one as the UTC midnight of its day, and no screen converts it to a zone. Everything
 * that reads one goes through `projectDay`: never the local getters of `Date` nor `labelFromDate`,
 * which would show the day before with a browser or a server west of UTC.
 */

/** The calendar day of a project date, `YYYY-MM-DD`; `null` without a date or with an invalid one. */
export function projectDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** A project date as `dd/mm/aaaa`, the same day for everyone. `—` without a date. */
export function formatProjectDay(value: string | Date | null | undefined): string {
  const day = projectDay(value);
  return day ? day.split('-').reverse().join('/') : '—';
}

/**
 * `true` when the day of `value` is before the team's today (PRY-01: overdue estimated close). Only
 * today depends on a zone, the «zona horaria del equipo» (DEC-31): never the one of the server that
 * renders the list, which would mark a project that closes today as overdue every evening.
 */
export function isPastDay(
  value: string | Date | null | undefined,
  timeZone: string,
  now: Date = new Date()
): boolean {
  const day = projectDay(value);
  return day !== null && day < dayIn(now, timeZone);
}

/** Whole days from the day of `value` to the team's today (PRY-01: «Vencida hace N días»). */
export function daysSince(value: string | Date, timeZone: string, now: Date = new Date()): number {
  const day = projectDay(value);
  if (!day) return 0;
  return Math.max(0, Math.round((Date.parse(dayIn(now, timeZone)) - Date.parse(day)) / 86_400_000));
}
