import { WorkedTime } from '@jiku/models';

/**
 * How many rows of `table` carry an id its sequence has not reached yet (#665, #697).
 *
 * A fixture that fixes an id (`WorkedTime.create({ id: 100, … })`) does not move the sequence, so the
 * database generates that id again later and an insert by core fails with a unique violation (500),
 * depending on how far earlier files and runs moved the sequence. Fixtures take their ids from the
 * sequence; a non-zero count here means one did not.
 */
export async function idsAheadOfSequence(table: 'worked_times' | 'unworked_times'): Promise<number> {
  const [rows] = await (WorkedTime.sequelize as any).query(
    `SELECT count(*)::int AS n FROM ${table} WHERE id > (SELECT last_value FROM ${table}_id_seq)`
  );
  return rows[0].n;
}
