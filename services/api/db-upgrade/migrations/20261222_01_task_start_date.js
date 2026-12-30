'use strict';

/**
 * #793 (TAR-37, DEC-53, 793-AC-01): the start date of a task («Inicio»).
 *
 * `objectives.start_date` is a nullable `varchar(255)`, the same type as `estimated_finish_date`: a
 * calendar day stored as `YYYY-MM-DD` text, with no time and no zone. The rule «the start is not
 * after the estimated finish date» is applied by core on create and edit; the database does not
 * enforce it because both dates are text.
 *
 * BACKFILL: every existing task takes the day of its `created_at` in the team's time zone
 * (`JIKU_TIME_ZONE`, the same variable api, core and web read; the api runs this migration when it
 * starts), except the ones whose estimated finish date is before that day, which stay without a
 * start. An estimated date that is not a `YYYY-MM-DD` day counts as none. No other column changes:
 * the update names only `start_date`, and `updated_at` is not touched.
 *
 * `startDate` is also added to the type of the task activity (TAR-12): a change of the start date
 * leaves an internal entry.
 *
 * It runs once: when the column already exists the backfill is skipped, so a task left without a
 * start after the deployment is never filled again. The `down` drops the column and the activity
 * entries of the start date: reversible in structure, not in data.
 */

const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

function teamTimeZone() {
  const value = process.env.JIKU_TIME_ZONE ? process.env.JIKU_TIME_ZONE.trim() : '';
  return value || DEFAULT_TIME_ZONE;
}

module.exports = {
  up: async (queryInterface) => {
    const { sequelize } = queryInterface;
    const [existing] = await sequelize.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'objectives' AND column_name = 'start_date'`
    );

    await sequelize.query(
      `ALTER TYPE enum_objective_activity_type_of_activity ADD VALUE IF NOT EXISTS 'startDate'`
    );

    if (existing.length > 0) {
      return;
    }

    await sequelize.transaction(async (transaction) => {
      await sequelize.query('ALTER TABLE objectives ADD COLUMN start_date varchar(255) NULL', { transaction });
      await sequelize.query(
        `UPDATE objectives AS o
            SET start_date = created.day
           FROM (
             SELECT id, to_char(created_at AT TIME ZONE :timeZone, 'YYYY-MM-DD') AS day
               FROM objectives
           ) AS created
          WHERE o.id = created.id
            AND NOT COALESCE(
              o.estimated_finish_date ~ '^\\d{4}-\\d{2}-\\d{2}'
              AND left(o.estimated_finish_date, 10) < created.day,
              false
            )`,
        { transaction, replacements: { timeZone: teamTimeZone() } }
      );
    });
  },

  down: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('ALTER TABLE objectives DROP COLUMN IF EXISTS start_date', { transaction });
      await sequelize.query(`DELETE FROM objective_activity WHERE type_of_activity = 'startDate'`, { transaction });
      await sequelize.query(
        'ALTER TYPE enum_objective_activity_type_of_activity RENAME TO enum_objective_activity_type_of_activity_old',
        { transaction }
      );
      await sequelize.query(
        `CREATE TYPE enum_objective_activity_type_of_activity AS ENUM (
          'title', 'state', 'area', 'comment', 'description', 'person', 'priority', 'estimatedFinishDate', 'stageId'
        )`,
        { transaction }
      );
      await sequelize.query(
        `ALTER TABLE objective_activity
          ALTER COLUMN type_of_activity TYPE enum_objective_activity_type_of_activity
          USING type_of_activity::text::enum_objective_activity_type_of_activity`,
        { transaction }
      );
      await sequelize.query('DROP TYPE enum_objective_activity_type_of_activity_old', { transaction });
    });
  },
};
