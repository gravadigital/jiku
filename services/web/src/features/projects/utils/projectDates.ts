const pad = (value: number) => String(value).padStart(2, '0');

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

/** The local calendar day of a date, as a comparable `YYYY-MM-DD`. */
function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * A date of a project or a client as `dd/mm/aaaa`, in the zone of whoever renders it (the
 * browser): the same zone the project form reads and writes them in, so the list, the detail
 * and the form show the same day. `—` without a date.
 */
export function formatProjectDay(value: string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** `true` when the day of `value` is before today (PRY-01: overdue estimated close). */
export function isPastDay(value: string | Date | null | undefined, now: Date = new Date()): boolean {
  const date = toDate(value);
  if (!date) return false;
  return localDay(date) < localDay(now);
}

/** Whole days from the day of `value` to the day of `now` (PRY-01: «Vencida hace N días»). */
export function daysSince(value: string | Date, now: Date = new Date()): number {
  const date = toDate(value);
  if (!date) return 0;
  const from = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const to = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((to - from) / 86_400_000));
}
