/**
 * Hours of the weekly allocation (requirement 790, DEC-44): the grid shows and assigns hours, the
 * api keeps minutes. The weekly capacity of a person is «horas por día» × 5 days.
 */

export const WORKING_DAYS = 5;

/** The weekly capacity, in hours (ASG-03). */
export const weeklyCapacityHours = (hoursPerDay: number): number => hoursPerDay * WORKING_DAYS;

/** Minutes to hours, as the api keeps them (790-AC-02). */
export const minutesToHours = (minutes: number): number => minutes / 60;

/** The share of the person's week, in percent (ASG-03). */
export const shareOfWeek = (minutes: number, hoursPerDay: number): number => {
  const capacity = weeklyCapacityHours(hoursPerDay);
  return capacity > 0 ? (minutesToHours(minutes) / capacity) * 100 : 0;
};

/**
 * The hours of the cell's menu (ASG-05): from 0 to the weekly capacity, in steps of half a working
 * day (**horas por día** / 2). Each value is a whole number of minutes (hours × 60).
 */
export const hourOptions = (hoursPerDay: number): number[] => {
  const step = hoursPerDay / 2;
  if (!(step > 0)) return [0];
  const capacity = weeklyCapacityHours(hoursPerDay);
  const options: number[] = [];
  for (let n = 0; n * step <= capacity + 1e-9; n++) options.push(n * step);
  return options;
};

/**
 * One decimal at most, without the floating-point error of the arithmetic (80% of 30h is
 * 24.000000000000004): rounded first, so a whole value never shows «.0».
 */
export const formatOneDecimal = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return rounded % 1 === 0 ? `${rounded}` : rounded.toFixed(1);
};

export const formatHours = (hours: number): string => `${formatOneDecimal(hours)}h`;

export const formatPercentage = (value: number): string => `${formatOneDecimal(value)}%`;
