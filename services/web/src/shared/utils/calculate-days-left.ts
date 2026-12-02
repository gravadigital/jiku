import { calendarDayIn } from './team-time-zone';

/**
 * Acepta `string` además de `Date` por el mismo motivo que `formatDate`: la api serializa las
 * fechas y los tipos de dominio de `web`, escritos a mano, las declaran `Date`.
 *
 * TAR-32 (#708, DEC-31): «today» is the team's current day in `timeZone` («zona horaria del
 * equipo»), not the browser's nor the server's. The target keeps its own calendar day.
 */
export const calculateDaysLeft = (
  date: Date | string,
  timeZone: string,
  now: Date = new Date()
): number => {
  const parsed = date instanceof Date ? date : new Date(date);
  let daysLeft = 0;

  const today = calendarDayIn(now, timeZone);
  const normalizedCurrentDate = new Date(today.year, today.month - 1, today.day);
  const normalizedTargetDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());

  if (normalizedCurrentDate.getTime() < normalizedTargetDate.getTime()) {
    const tempDate = new Date(normalizedCurrentDate.getTime());

    while (tempDate.getTime() < normalizedTargetDate.getTime()) {
      const dayOfWeek = tempDate.getDay();
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        daysLeft += 1;
      }
      tempDate.setDate(tempDate.getDate() + 1);
    }
  } else if (normalizedCurrentDate.getTime() > normalizedTargetDate.getTime()) {
    const tempDate = new Date(normalizedTargetDate.getTime());

    while (tempDate.getTime() < normalizedCurrentDate.getTime()) {
      const dayOfWeek = tempDate.getDay();
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        daysLeft -= 1;
      }
      tempDate.setDate(tempDate.getDate() + 1);
    }
  }

  return daysLeft;
};
