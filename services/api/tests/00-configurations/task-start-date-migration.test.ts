import 'mocha';
import 'should';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { Project, User } from '@jiku/models';
import { initDb } from '../mocks/app';
import { sequelize } from '../../lib/models';
import { dayIn, teamTimeZone } from '../../lib/utils/team-time-zone';

/**
 * `20261222_01_task_start_date` (#793): `objectives.start_date`, backfilled with the day of
 * `created_at` in the team's time zone, except for the tasks whose estimated finish date is before
 * that day (793-AC-01).
 *
 * Applied by hand on the real database, as the other migration tests do: `down()` puts the schema
 * as it was before the deployment, rows are written with raw SQL, and `up()` is the deployment. The
 * file leaves the migration applied.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261222_01_task_start_date.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const migration = require(MIGRATION_PATH);

const up = () => migration.up(sequelize.getQueryInterface(), SequelizeLib);
const down = () => migration.down(sequelize.getQueryInterface(), SequelizeLib);

const PROJECT = 7931;
const USER = 'zitadel-sub-01';

type Row = Record<string, unknown>;

function rows(ids: number[]): Promise<Row[]> {
  return sequelize.query<Row>('SELECT * FROM objectives WHERE id IN (:ids) ORDER BY id', {
    type: QueryTypes.SELECT,
    replacements: { ids },
  });
}

describe('migration 20261222_01 — the start date of the tasks (#793)', () => {
  const ids: number[] = [];

  before(async function () {
    this.timeout(60000);
    await initDb();
    await User.upsert({ id: USER, name: 'User 01', username: 'user01', email: 'user01@mail.com' } as any);
    await Project.create({
      id: PROJECT, code: 'M793', name: 'Proyecto 793', type: 'comercial', status: 'activo', priority: 1,
      initDate: new Date(), createdBy: USER,
    } as any);
  });

  after(async () => {
    await up();
    await sequelize.query('DELETE FROM objectives WHERE project_id = :p', { replacements: { p: PROJECT } });
    await Project.destroy({ where: { id: PROJECT } });
    await User.destroy({ where: { id: USER } });
  });

  it('[793-AC-01] every existing task takes the day of its creation in the team\'s time zone, unless its estimated date is earlier; nothing else changes', async () => {
    await down();

    // 02:30 UTC on 2026-03-05 is still 2026-03-04 in Buenos Aires (UTC-3): the day is the team's.
    const createdAt = '2026-03-05T02:30:00.000Z';
    const creationDay = dayIn(new Date(createdAt), teamTimeZone());
    const cases: (string | null)[] = [
      null, // no estimated date → the creation day
      '2026-03-20', // after → the creation day
      creationDay, // the same day → the creation day
      '2026-03-01', // before → no start
      '2026-03-01T10:00:00.000Z', // a legacy text with a time, before → no start
      'sin fecha', // not a day → counts as none
    ];
    for (const estimated of cases) {
      const [[row]] = await sequelize.query(
        `INSERT INTO objectives (title, description, estimated_finish_date, state, priority, area,
                                 visibility_level, project_id, created_by, created_at, updated_at)
         VALUES ('Tarea vieja', 'Descripción', :estimated, 'activo', 2, 'desarrollo', 'internal',
                 :project, :user, :createdAt, '2026-04-01T12:00:00.000Z') RETURNING id`,
        { replacements: { estimated, project: PROJECT, user: USER, createdAt } }
      ) as any;
      ids.push(row.id);
    }
    const before = await rows(ids);
    before.forEach((row) => row.should.not.have.property('start_date'));

    await up();

    const after = await rows(ids);
    after.map((row) => row.start_date).should.deepEqual([
      creationDay, creationDay, creationDay, null, null, creationDay,
    ]);
    after.forEach((row, index) => {
      const { start_date: _ignored, ...rest } = row;
      rest.should.deepEqual(before[index]);
    });
    if (teamTimeZone() === 'America/Argentina/Buenos_Aires') creationDay.should.equal('2026-03-04');
  });

  it('[793-AC-01] the column is a nullable varchar like the estimated date, and running it again changes nothing', async () => {
    await sequelize.query("UPDATE objectives SET start_date = NULL WHERE id = :id", { replacements: { id: ids[0] } });
    await up();

    const [column] = await sequelize.query<Row>(
      `SELECT data_type, character_maximum_length, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'objectives' AND column_name = 'start_date'`,
      { type: QueryTypes.SELECT }
    );
    column.should.deepEqual({ data_type: 'character varying', character_maximum_length: 255, is_nullable: 'YES' });
    // A task left without a start after the deployment is not filled again.
    ((await rows([ids[0]]))[0].start_date === null).should.be.true();

    const [type] = await sequelize.query<{ values: string }>(
      `SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) AS values FROM pg_enum
        WHERE enumtypid = 'enum_objective_activity_type_of_activity'::regtype`,
      { type: QueryTypes.SELECT }
    );
    type.values.split(',').should.containEql('startDate');
  });
});
