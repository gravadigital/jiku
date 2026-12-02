import 'mocha';
import 'should';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { initDb } from '../mocks/app';
import { sequelize } from '../../lib/models';

/**
 * `20261202_01_seed_hours_per_day` (#704): an installation built from the schema baseline gets
 * «horas por día» = 6, and one that already has a value keeps it. Applied by hand on the real
 * database, as the other migration tests do; the file leaves the row as it found it.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261202_01_seed_hours_per_day.js');
 
const migration = require(MIGRATION_PATH);

function up(): Promise<unknown> {
  return migration.up(sequelize.getQueryInterface(), SequelizeLib);
}

async function hoursPerDay(): Promise<string[]> {
  const rows = await sequelize.query<{ value: string }>(
    'SELECT value FROM system_settings WHERE key = \'hours_per_day\'',
    { type: QueryTypes.SELECT }
  );
  return rows.map((row) => row.value);
}

describe('migration 20261202_01 — «horas por día» seeded when missing (#704)', () => {
  let saved: string[];

  before(async function () {
    this.timeout(60000);
    await initDb();
    saved = await hoursPerDay();
  });

  after(async () => {
    await sequelize.query('DELETE FROM system_settings WHERE key = \'hours_per_day\'');
    for (const value of saved) {
      await sequelize.query(
        'INSERT INTO system_settings (key, value, created_at, updated_at) VALUES (\'hours_per_day\', :value, now(), now())',
        { replacements: { value } }
      );
    }
  });

  it('[704-AC-01] an installation without the key gets «horas por día» = 6', async () => {
    await sequelize.query('DELETE FROM system_settings WHERE key = \'hours_per_day\'');

    await up();

    (await hoursPerDay()).should.deepEqual(['6']);
  });

  it('[704-AC-01] a value already set is kept, and running it again changes nothing', async () => {
    await sequelize.query('UPDATE system_settings SET value = \'8\' WHERE key = \'hours_per_day\'');

    await up();
    await up();

    (await hoursPerDay()).should.deepEqual(['8']);
  });
});
