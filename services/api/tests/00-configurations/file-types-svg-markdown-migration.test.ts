import 'mocha';
import 'should';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { initDb } from '../mocks/app';
import { sequelize } from '../../lib/models';

/**
 * `20261129_01_file_types_svg_out_markdown_in` (#631, ARC-06, DEC-25): the allowed file types an
 * installation already has lose SVG and gain Markdown, and nothing else of the operator's lists
 * changes. Applied by hand on the real database, as the other migration tests do.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261129_01_file_types_svg_out_markdown_in.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const migration = require(MIGRATION_PATH);

const EXTENSIONS = 'file-allowed-extensions';
const MIME_TYPES = 'file-allowed-mime-types';

function up(): Promise<unknown> {
  return migration.up(sequelize.getQueryInterface(), SequelizeLib);
}

function down(): Promise<unknown> {
  return migration.down(sequelize.getQueryInterface(), SequelizeLib);
}

async function setValue(key: string, value: string): Promise<void> {
  await sequelize.query(
    `INSERT INTO system_settings (key, value, created_at, updated_at) VALUES (:key, :value, now(), now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    { replacements: { key, value } }
  );
}

async function valueOf(key: string): Promise<string | undefined> {
  const rows = await sequelize.query<{ value: string }>('SELECT value FROM system_settings WHERE key = :key', {
    type: QueryTypes.SELECT,
    replacements: { key },
  });
  return rows[0]?.value;
}

describe('migration 20261129_01 — SVG out, Markdown in, in the loaded settings (#631)', () => {
  let saved: Array<{ key: string; value: string }>;

  before(async function () {
    this.timeout(60000);
    await initDb();
    saved = await sequelize.query<{ key: string; value: string }>(
      'SELECT key, value FROM system_settings WHERE key IN (:keys)',
      { type: QueryTypes.SELECT, replacements: { keys: [EXTENSIONS, MIME_TYPES] } }
    );
  });

  after(async () => {
    await sequelize.query('DELETE FROM system_settings WHERE key IN (:keys)', { replacements: { keys: [EXTENSIONS, MIME_TYPES] } });
    for (const row of saved) await setValue(row.key, row.value);
  });

  it('[ARC-06] the loaded lists lose .svg / image/svg+xml and gain .md / text/markdown, the rest as the operator left it', async () => {
    // An operator's own list: another order, a spelling of its own, an extra type, no .txt.
    await setValue(EXTENSIONS, '.PDF, .png,.SVG,.heic');
    await setValue(MIME_TYPES, 'application/pdf,image/svg+xml, image/png,image/heic');

    await up();

    (await valueOf(EXTENSIONS))!.should.equal('.PDF, .png,.heic,.md');
    (await valueOf(MIME_TYPES))!.should.equal('application/pdf, image/png,image/heic,text/markdown');
  });

  it('[ARC-06] running it again changes nothing, and a list that already had Markdown does not get it twice', async () => {
    await setValue(EXTENSIONS, '.pdf,.md');
    await setValue(MIME_TYPES, 'application/pdf,TEXT/MARKDOWN');

    await up();
    await up();

    (await valueOf(EXTENSIONS))!.should.equal('.pdf,.md');
    (await valueOf(MIME_TYPES))!.should.equal('application/pdf,TEXT/MARKDOWN');
  });

  it('[ARC-06] without the rows it creates none: the factory values apply', async () => {
    await sequelize.query('DELETE FROM system_settings WHERE key IN (:keys)', { replacements: { keys: [EXTENSIONS, MIME_TYPES] } });

    await up();

    (await valueOf(EXTENSIONS) === undefined).should.be.true();
    (await valueOf(MIME_TYPES) === undefined).should.be.true();
  });

  it('[ARC-06] the seed of an installation of before #631 ends without SVG and with Markdown', async () => {
    await setValue(EXTENSIONS, '.jpg,.jpeg,.png,.gif,.webp,.svg,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv');
    await setValue(
      MIME_TYPES,
      'image/jpeg,image/png,image/gif,image/webp,image/svg+xml,application/pdf,application/msword,' +
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,' +
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/csv'
    );

    await up();

    (await valueOf(EXTENSIONS))!.should.equal('.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.md');
    (await valueOf(MIME_TYPES))!.should.not.containEql('svg');
    (await valueOf(MIME_TYPES))!.should.endWith('text/plain,text/csv,text/markdown');
  });

  it('[ARC-06] a blank list, which today means the factory values, is left as it is', async () => {
    await setValue(EXTENSIONS, '  ');
    await setValue(MIME_TYPES, ' , ');

    await up();

    (await valueOf(EXTENSIONS))!.should.equal('  ');
    (await valueOf(MIME_TYPES))!.should.equal(' , ');
  });

  it('the down puts SVG back and takes Markdown out', async () => {
    await setValue(EXTENSIONS, '.pdf,.md');
    await setValue(MIME_TYPES, 'application/pdf,text/markdown');

    await down();

    (await valueOf(EXTENSIONS))!.should.equal('.pdf,.svg');
    (await valueOf(MIME_TYPES))!.should.equal('application/pdf,image/svg+xml');
  });
});
