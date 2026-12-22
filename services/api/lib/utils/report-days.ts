/**
 * Minutes per day of the hours reports (#791, HOR-14, HOR-15, DEC-41): every grouped row of a report
 * carries, besides its total, the minutes of each day of the range that has loads.
 */

export interface DayMinutes {
  date: string;
  minutes: number;
}

/** Minutes by day (`YYYY-MM-DD`) of one grouped row, while it is being summed. */
export type DayTotals = Map<string, number>;

/**
 * The day of a load as it is stored, `YYYY-MM-DD`: `worked_times.date` is midnight UTC of the day
 * (a `Date` once read), `unworked_times.date` a `date` (a string). No time zone is applied.
 */
export function storedDay(date: Date | string): string {
  if (date instanceof Date) return date.toISOString().slice(0, 10);
  return String(date).slice(0, 10);
}

export function addDayMinutes(totals: DayTotals, day: string, minutes: number): void {
  totals.set(day, (totals.get(day) ?? 0) + minutes);
}

/** The days with loads, oldest first. */
export function dayList(totals: DayTotals): DayMinutes[] {
  return Array.from(totals.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, minutes]) => ({ date, minutes }));
}
