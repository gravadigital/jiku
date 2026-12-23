import joi from 'joi';
import { Op, literal } from 'sequelize';

/**
 * Pieces shared by the manager's listings and their counts (LIS, #786): the CSV parameters, the
 * text search that understands `#{n}`, and the counts per option of a panel group.
 */

/** Longest text search of a listing and its counts (PRY-E7, REQ-E22, TAR-E17), as Documentación's (DOC-04). */
export const SEARCH_MAX = 1000;

/** The text search parameter of a listing: at most SEARCH_MAX characters, or a 400. */
export const joiSearch = () => joi.string().max(SEARCH_MAX);

/** Largest value of a PostgreSQL `integer`: a longer id matches nothing instead of a 500. */
const PG_INT_MAX = 2147483647;

export function csv(value: unknown): string[] {
  if (value === undefined || value === null || value === '') return [];
  return String(value)
    .split(',')
    .map((member) => member.trim())
    .filter((member) => member.length > 0);
}

/** A CSV query parameter whose every member belongs to `allowed` (one wrong member is a 400). */
export function joiCsvOf(name: string, allowed: readonly string[]) {
  return joi
    .string()
    .custom((value, helpers) => {
      // Split without dropping empty members: `a,,b` is malformed, not `a,b`.
      const members = String(value).split(',').map((member) => member.trim());
      if (!members.every((member) => allowed.includes(member))) {
        return helpers.error('any.only');
      }
      return value;
    }, `CSV of ${name}`)
    .messages({ 'any.only': `"${name}" must be one of [${allowed.join(', ')}]` });
}

/** An id that fits a PostgreSQL integer, or null. */
function asId(text: string): number | null {
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= 1 && n <= PG_INT_MAX ? n : null;
}

/**
 * The text search of a listing (REQ-22, TAR-16): «#{n}» is only the item {n}; only digits, the item
 * with that id or the texts that contain them; any other text, the texts that contain it, ignoring
 * case. `textConditions` are the columns the text is looked for in.
 */
export function searchCondition(search: unknown, textConditions: (like: string) => any[]): any | null {
  if (search === undefined || search === null) return null;
  const text = String(search).trim();
  if (!text) return null;
  const hash = /^#(\d+)$/.exec(text);
  if (hash) {
    const id = asId(hash[1]);
    return id === null ? literal('FALSE') : { id };
  }
  const like = '%' + text + '%';
  const byText = textConditions(like);
  if (/^\d+$/.test(text)) {
    const id = asId(text);
    return { [Op.or]: [...(id === null ? [] : [{ id }]), ...byText] };
  }
  return byText.length === 1 ? byText[0] : { [Op.or]: byText };
}

/**
 * `{ value: count }` for every allowed value, zero included, from the rows of a `GROUP BY`
 * (`value`, `n`). `keyOf` maps a stored value to its option (null → `sin_tipo`).
 */
export function countsOf(
  rows: readonly any[],
  allowed: readonly string[],
  keyOf: (value: any) => string = (value) => String(value)
): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(allowed.map((value) => [value, 0]));
  rows.forEach((row) => {
    const key = keyOf(row.value);
    if (key in out) out[key] += Number(row.n);
  });
  return out;
}

/** `{ [Op.and]: conditions }`, or `{}` without conditions. */
export function whereOf(conditions: readonly any[]): any {
  return conditions.length === 0 ? {} : { [Op.and]: conditions };
}
