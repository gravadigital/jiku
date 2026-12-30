/** The strongest tint: half the week or more. */
const STRONGEST_MIX = 60;

function tintMix(percentage: number): number {
  return Math.min(STRONGEST_MIX, Math.ceil(percentage / 10) * 10 + 10);
}

/**
 * The background of a matrix cell (requirement 134, «Asignación»): the brand green mixed in steps
 * of ten by the share of the person's week, from 20% (up to 10% of the week) to 60% (half the
 * week or more), as the design's cells. Empty for a cell at 0.
 */
export function cellTint(percentage: number): string | undefined {
  if (!(percentage > 0)) return undefined;
  return `color-mix(in srgb, var(--primary) ${tintMix(percentage)}%, transparent)`;
}

/**
 * Whether the cell carries the strongest tint, where the light text of the dark mode no longer
 * reaches 4.5:1 and the cell switches to a dark one (requirement 816).
 */
export function hasStrongestTint(percentage: number): boolean {
  return tintMix(percentage) === STRONGEST_MIX;
}
