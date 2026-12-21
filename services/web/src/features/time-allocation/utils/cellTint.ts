/**
 * The background of a matrix cell (requirement 134, «Asignación»): the brand green mixed in steps
 * of ten by the share of the person's week, from 20% (up to 10% of the week) to 60% (half the
 * week or more), as the design's cells. Empty for a cell at 0.
 */
export function cellTint(percentage: number): string | undefined {
  if (!(percentage > 0)) return undefined;
  const mix = Math.min(60, Math.ceil(percentage / 10) * 10 + 10);
  return `color-mix(in srgb, var(--primary) ${mix}%, transparent)`;
}
