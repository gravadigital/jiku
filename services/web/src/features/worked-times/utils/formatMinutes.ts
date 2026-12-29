/** `3h`, `7h 30m`, `0h`: the hours of the day cards and the day's total (requirement 134). */
export const formatShortHours = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
};
