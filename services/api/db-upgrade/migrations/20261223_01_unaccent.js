'use strict';

/**
 * The `unaccent` extension for the global search (#787, DEC-51).
 *
 * WHY: the global search of the api (`GET /api/search`) compares names, codes and titles without
 * case or accents («diseno» finds «Diseño»): `unaccent(column) ILIKE unaccent(pattern)`. Only that
 * search uses it; the listings keep comparing as they did.
 *
 * `unaccent` is a "trusted" extension since PostgreSQL 13: the owner of the database creates it,
 * without a superuser, as `pg_trgm` in 20260923_02. It ships in the contrib modules of the official
 * `postgres` images. The read-only role of the api calls `unaccent()` through the default EXECUTE
 * that PUBLIC has on functions.
 *
 * The `down` does NOT drop the extension: something else may be using it, as with `pg_trgm`.
 */

const CREATE = 'CREATE EXTENSION IF NOT EXISTS unaccent;';

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(CREATE);
  },

  down: async () => {
    // Nothing: see above.
  },
};
