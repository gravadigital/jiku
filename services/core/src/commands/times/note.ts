import joi from 'joi';

/** #789 (HOR-23, AUS-12): the longest note, counted after trimming. The column is `varchar(500)`. */
export const NOTE_MAX_LENGTH = 500;

/**
 * The optional note of a worked time or an absence, as the bus accepts it: a string or `null`.
 *
 * `.trim()` WITH `convert: true` (`validateWith`) trims before `max` counts, so 500 is the limit of
 * the stored text. `''` is allowed so a blank or whitespace-only note is «sin nota»: `toNote` turns
 * it into `null`. Core validates it too, not only the api: the bus is an entry of its own.
 */
export const noteSchema = joi.string().trim().max(NOTE_MAX_LENGTH).allow(null, '');

/** The value to store: the trimmed text, or `null` for an absent, empty or blank note. */
export function toNote(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
