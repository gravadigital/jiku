'use strict';

/**
 * #704: `hours_per_day` (the parameter «horas por día», 6) in every installation.
 *
 * `20260206_01_system_settings` created the table and seeded the key, but an installation built
 * from an empty database starts from the schema baseline (`../baseline.js`), which records that
 * migration as applied without copying its data: a new installation had no row, and the read of
 * «horas por día» answered «Internal error» («Asignación de Tiempo» could not load).
 *
 * The other settings keys the migrations seed (the file and notification keys, 20260819_05 and
 * 20260917_01) come after the baseline and run on a new installation, so only this one is missing.
 *
 * It inserts the key only when it is missing: a value an operator already set is never changed.
 * The `down` removes nothing, because it cannot tell a seeded row from one an operator set.
 */
module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(`
      INSERT INTO system_settings (key, value, created_at, updated_at)
      VALUES ('hours_per_day', '6', now(), now())
      ON CONFLICT (key) DO NOTHING;
    `);
  },

  down: () => Promise.resolve(),
};
