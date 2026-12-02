import { addDays, dayIn, weekdayOf } from '@/shared/utils/team-time-zone';

/**
 * The last weekday up to the team's current day (HOR-08, requirement 708): today on a weekday,
 * Friday on a weekend. «Today» is the one of the team time zone, never the browser's.
 */
export const getLastWeekday = (timeZone: string, now: Date = new Date()): string => {
  const today = dayIn(now, timeZone);
  const dayOfWeek = weekdayOf(today);
  if (dayOfWeek === 0) return addDays(today, -2);
  if (dayOfWeek === 6) return addDays(today, -1);
  return today;
};

/** The last 8 weekdays up to the team's current day, newest first (HOR-08). */
export const getVisibleDates = (timeZone: string, now: Date = new Date()): string[] => {
  const today = dayIn(now, timeZone);
  const weekdays: string[] = [];
  let daysBack = 0;
  while (weekdays.length < 8) {
    const day = addDays(today, -daysBack);
    const dow = weekdayOf(day);
    if (dow !== 0 && dow !== 6) weekdays.push(day);
    daysBack++;
  }
  return weekdays;
};
