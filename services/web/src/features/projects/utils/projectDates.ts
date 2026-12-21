import { calendarDayIn, dayIn } from '@/shared/utils/team-time-zone';

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A date of a project as `dd/mm/aaaa`, the calendar day it falls on in the «zona horaria del
 * equipo» (requirement 708): never the browser's zone. `—` without a date.
 */
export function formatProjectDay(value: string | Date | null | undefined, timeZone: string): string {
  if (!value) return '—';
  const instant = value instanceof Date ? value : new Date(value);
  if (isNaN(instant.getTime())) return '—';
  const { year, month, day } = calendarDayIn(instant, timeZone);
  return `${pad(day)}/${pad(month)}/${year}`;
}

/** `true` when the day of `value` is before the team's today (PRY-01: overdue estimated close). */
export function isPastDay(
  value: string | Date | null | undefined,
  timeZone: string,
  now: Date = new Date()
): boolean {
  if (!value) return false;
  const instant = value instanceof Date ? value : new Date(value);
  if (isNaN(instant.getTime())) return false;
  return dayIn(instant, timeZone) < dayIn(now, timeZone);
}
