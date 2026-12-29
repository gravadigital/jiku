'use strict';

/**
 * #789 (HOR-23, AUS-12): an optional note on every worked time and every absence.
 *
 * Two nullable columns, `varchar(500)`: the commands trim the text and store an empty one as NULL
 * («sin nota»), so 500 is the limit after trimming. The note of an absence is personal data (it can
 * explain an absence for health reasons); see `_jflow/db-schemas/`.
 *
 * ADDITIVE ONLY: the rows that existed before keep every other column as it was and get NULL
 * (789-AC-02). Adding a nullable column without a default is a catalog change in PostgreSQL: no
 * table rewrite, and the ACCESS EXCLUSIVE lock lasts microseconds.
 *
 * `IF NOT EXISTS` / `IF EXISTS`: the migration runs when the api starts, and running it twice must
 * not stop the api. The `down` drops the columns and with them every note written since: it is
 * reversible in structure, not in data.
 */
module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE worked_times ADD COLUMN IF NOT EXISTS note varchar(500) NULL;
      ALTER TABLE unworked_times ADD COLUMN IF NOT EXISTS note varchar(500) NULL;
    `);
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.query(`
      ALTER TABLE worked_times DROP COLUMN IF EXISTS note;
      ALTER TABLE unworked_times DROP COLUMN IF EXISTS note;
    `);
  },
};
