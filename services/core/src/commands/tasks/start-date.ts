import joi from 'joi';
import { ErrorCode, Reply, failure } from '@jiku/nats-protocol';
import { dayIn } from '../times/week';

/**
 * #793 · The start date of a task («Inicio», TAR-37, DEC-53): a calendar day `YYYY-MM-DD`, with no
 * time and no zone, stored as text like the estimated finish date.
 *
 * Pure: it reads neither the clock (the instant has a default only so a test can fix it) nor
 * `process.env` (the command passes the team's time zone from `getTimeZone()`).
 */

/** Only a real calendar day `YYYY-MM-DD`: `2026-02-30` or a date-time is refused (TAR-E1). */
export const startDateSchema = joi
  .string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .custom((value: string, helpers) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
      ? value
      : helpers.error('any.invalid');
  })
  .allow(null)
  .messages({
    'string.pattern.base': '"startDate" must be a calendar day YYYY-MM-DD',
    'any.invalid': '"startDate" must be a calendar day YYYY-MM-DD',
  });

/** TAR-E19: the text of the refusal, the same the web shows under «Finalización estimada». */
export const START_AFTER_FINISH_MESSAGE = 'La fecha estimada de finalización no puede ser anterior al inicio';

/** The `YYYY-MM-DD` day of a stored or received date, or null when it has none. */
export function dayOf(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/**
 * TAR-37 with DEC-53: the start of a task created without one is the team's current day, unless the
 * estimated finish date is before that day; then it has none (as the migration left the existing
 * tasks: an integrator that does not send it keeps creating tasks with a past estimated date).
 */
export function defaultStartDate(
  estimatedFinishDate: unknown,
  timeZone: string,
  now: Date = new Date()
): string | null {
  const today = dayIn(now, timeZone);
  const finish = dayOf(estimatedFinishDate);
  return finish !== null && finish < today ? null : today;
}

/** TAR-E19: the task would have an estimated finish date before its start → `invalid_fields`. */
export function startAfterFinish(startDate: unknown, estimatedFinishDate: unknown): Reply<never> | null {
  const start = dayOf(startDate);
  const finish = dayOf(estimatedFinishDate);
  return start !== null && finish !== null && finish < start
    ? failure(ErrorCode.INVALID_FIELDS, START_AFTER_FINISH_MESSAGE)
    : null;
}
