import 'mocha';
import 'should';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { sequelize } from '../../lib/models';

/**
 * `20261223_01_unaccent` (#787, DEC-51): the `unaccent` extension the global search compares with.
 * Applied by hand on the real database, as the other migration tests do; it leaves it applied.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261223_01_unaccent.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const migration = require(MIGRATION_PATH);

const up = () => migration.up(sequelize.getQueryInterface(), SequelizeLib);
const down = () => migration.down(sequelize.getQueryInterface(), SequelizeLib);

const extensions = () =>
  sequelize.query<{ extname: string }>("SELECT extname FROM pg_extension WHERE extname = 'unaccent'", {
    type: QueryTypes.SELECT,
  });

describe('migration 20261223_01 — unaccent for the global search (#787)', () => {
  it('[BSQ-12] creates the unaccent extension, which compares without accents', async () => {
    await up();
    (await extensions()).should.have.length(1);
    const [row] = await sequelize.query<{ plain: string; match: boolean }>(
      "SELECT unaccent('Diseño Cotización') AS plain, unaccent('Diseño') ILIKE unaccent('%diseno%') AS match",
      { type: QueryTypes.SELECT }
    );
    row.should.eql({ plain: 'Diseno Cotizacion', match: true });
  });

  it('runs twice without failing, and its down keeps the extension', async () => {
    await up();
    await up();
    await down();
    (await extensions()).should.have.length(1);
  });
});
