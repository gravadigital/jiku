import { addDays, weekdayOf } from '@/shared/utils/team-time-zone';
import { isWorkingDay } from './days';
import type { ReportDayMinutes } from '../types/worked-time.types';

/** Up to this many days the report has one column per day; a longer period, one per week (HOR-28). */
export const MAX_DAY_COLUMNS = 14;

export interface ReportColumn {
  readonly key: string;
  /** «Lun 19» for a day, «Sem 1/12» for a week. */
  readonly label: string;
  /** The whole span of the column, for its tooltip. */
  readonly title: string;
  /** The days (`YYYY-MM-DD`) the column sums. */
  readonly dates: readonly string[];
  /** A day column: its day; a week column: `null`. */
  readonly day: string | null;
  /** Saturday or Sunday (only a day column). */
  readonly weekend: boolean;
}

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const dayNumber = (date: string): number => Number(date.slice(8, 10));
const dayMonth = (date: string): string => `${dayNumber(date)}/${Number(date.slice(5, 7))}`;

/** Every day from `dateFrom` to `dateTo`, both included. */
export function periodDates(dateFrom: string, dateTo: string): string[] {
  const dates: string[] = [];
  for (let date = dateFrom; date <= dateTo; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/**
 * The columns of the report (HOR-28): one per day when the period has up to 14 days; otherwise one
 * per week from Monday to Sunday, cut to the borders of the period.
 */
export function reportColumns(dateFrom: string, dateTo: string): ReportColumn[] {
  const dates = periodDates(dateFrom, dateTo);
  if (dates.length <= MAX_DAY_COLUMNS) {
    return dates.map((date) => ({
      key: date,
      label: `${WEEKDAYS[weekdayOf(date)]} ${dayNumber(date)}`,
      title: date.split('-').reverse().join('/'),
      dates: [date],
      day: date,
      weekend: !isWorkingDay(date),
    }));
  }
  const weeks: string[][] = [];
  for (const date of dates) {
    if (weeks.length === 0 || weekdayOf(date) === 1) weeks.push([]);
    weeks[weeks.length - 1].push(date);
  }
  return weeks.map((week) => {
    const first = week[0];
    const last = week[week.length - 1];
    return {
      key: first,
      label: `Sem ${dayMonth(first)}`,
      title: `${dayMonth(first)} al ${dayMonth(last)}`,
      dates: week,
      day: null,
      weekend: false,
    };
  });
}

/** The minutes by day of a row, from the list the api gives. */
export function minutesByDay(
  days: readonly ReportDayMinutes[] | undefined
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const { date, minutes } of days ?? []) result[date] = (result[date] ?? 0) + minutes;
  return result;
}

/** Adds the minutes by day of `from` into `into`. */
export function addMinutesByDay(into: Record<string, number>, from: Record<string, number>): void {
  for (const [date, minutes] of Object.entries(from)) into[date] = (into[date] ?? 0) + minutes;
}

/** The value of a column: the sum of its days. */
export function columnMinutes(byDay: Record<string, number>, column: ReportColumn): number {
  return column.dates.reduce((sum, date) => sum + (byDay[date] ?? 0), 0);
}

/**
 * HOR-29: a person's day is short when it is a working day (HOR-09, DEC-36) already over — before
 * the team's current day (DEC-40) — whose worked plus absence minutes do not reach the minimum.
 */
export function isShortDay(
  date: string,
  minutes: number,
  minimumMinutes: number,
  today: string
): boolean {
  return date < today && isWorkingDay(date) && minutes < minimumMinutes;
}

/** «7,5h», «313,5h», «0,33h»: hours with up to two decimals and a decimal comma (the design's figures). */
export function formatDecimalHours(minutes: number): string {
  const hours = Math.round((minutes / 60) * 100) / 100;
  return `${String(hours).replace('.', ',')}h`;
}

/** «6», «7,5»: the «horas por día» as the texts of the report say it. */
export function formatHoursValue(hours: number): string {
  return String(hours).replace('.', ',');
}
