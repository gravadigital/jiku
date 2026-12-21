import { dayIn } from '@/shared/utils/team-time-zone';

const pad = (value: number) => String(value).padStart(2, '0');

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

/**
 * A date of a project or a client as `dd/mm/aaaa`, in the zone of whoever renders it (the
 * browser, or the web server for the «Proyectos» list), as before requirement 134. What a stored
 * project date means is an open question of its own. `—` without a date.
 */
export function formatProjectDay(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/**
 * `true` when the day of `value` is before the team's today (PRY-01: overdue estimated close).
 * Both days in the «zona horaria del equipo» (DEC-31): never the zone of the server that renders
 * the list, which would mark a project that closes today as overdue every evening.
 */
export function isPastDay(
  value: string | Date | null | undefined,
  timeZone: string,
  now: Date = new Date()
): boolean {
  const date = toDate(value);
  if (!date) return false;
  return dayIn(date, timeZone) < dayIn(now, timeZone);
}

/** Whole days from the day of `value` to the team's today (PRY-01: «Vencida hace N días»). */
export function daysSince(value: string | Date, timeZone: string, now: Date = new Date()): number {
  const date = toDate(value);
  if (!date) return 0;
  const from = Date.parse(dayIn(date, timeZone));
  const to = Date.parse(dayIn(now, timeZone));
  return Math.max(0, Math.round((to - from) / 86_400_000));
}
