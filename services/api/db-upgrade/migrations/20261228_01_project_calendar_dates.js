'use strict';

/**
 * #798 (PRY-20, DEC-63, DEC-64, 798-AC-01): the start date and the estimated close of a project are
 * calendar days, stored as the UTC midnight of the day. `projects.init_date` and `projects.end_date`
 * keep their type (`timestamptz`); core writes only midnights from this version on, and this
 * migration fixes the rows written before:
 *
 *   - exactly 00:00:00 UTC: it arrived as a date alone, and it already is its day. Unchanged;
 *   - anything else: the midnight of the browser that saved the form, or the moment of the creation.
 *     It becomes its day in the team's time zone (`JIKU_TIME_ZONE`, the same variable api, core and
 *     web read; the api runs this migration when it starts), at 00:00 UTC;
 *   - no date: it stays without one.
 *
 * No other column changes: `updated_at` is not touched. Running it again changes nothing, because
 * every date is already at 00:00 UTC.
 *
 * NOT REVERSIBLE: the original time is lost, so the `down` does nothing (the stored days stay valid
 * for the previous version, which reads them as moments).
 *
 * Because it cannot be undone, the zone is checked first, as the services do when they start:
 * PostgreSQL accepts names they refuse, and reads some with the opposite sign (`UTC-3` as UTC+3).
 */

const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** The same rule as `lib/utils/team-time-zone.ts`; a migration does not import the service's code. */
function teamTimeZone() {
  const value = (process.env.JIKU_TIME_ZONE || '').trim() || DEFAULT_TIME_ZONE;
  let valid = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(value);
  if (valid) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    throw new Error(
      `La variable de entorno JIKU_TIME_ZONE no es una zona horaria válida: «${value}». ` +
        'Tiene que ser un nombre IANA, por ejemplo America/Argentina/Buenos_Aires.'
    );
  }
  return value;
}

const isDay = (column) => `date_trunc('day', ${column} AT TIME ZONE 'UTC') = ${column} AT TIME ZONE 'UTC'`;

const toDay = (column) => `CASE WHEN ${isDay(column)} THEN ${column}
       ELSE date_trunc('day', ${column} AT TIME ZONE :timeZone) AT TIME ZONE 'UTC' END`;

module.exports = {
  up: async (queryInterface) => {
    // One statement: all the rows or none.
    await queryInterface.sequelize.query(
      `UPDATE projects
          SET init_date = ${toDay('init_date')},
              end_date = ${toDay('end_date')}
        WHERE NOT (${isDay('init_date')}) OR NOT (${isDay('end_date')})`,
      { replacements: { timeZone: teamTimeZone() } }
    );
  },

  down: () => Promise.resolve(),
};
