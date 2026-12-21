import 'mocha';
import 'should';
import request from 'supertest';
import { Application } from 'express';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { Person, Project, User } from '@jiku/models';
import { initDb, start } from '../mocks/app';
import { sequelize } from '../../lib/models';
import { dayOffset } from '../helpers/dates';

/**
 * `20261221_01_time_notes` (#789): `worked_times.note` and `unworked_times.note`, `varchar(500)` NULL.
 *
 * Applied by hand on the real database, as the other migration tests do: `down()` puts the schema
 * as it was before the deployment, rows are written with raw SQL (the models already declare the
 * column), and `up()` is the deployment. The file leaves the migration applied.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261221_01_time_notes.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const migration = require(MIGRATION_PATH);

const up = () => migration.up(sequelize.getQueryInterface(), SequelizeLib);
const down = () => migration.down(sequelize.getQueryInterface(), SequelizeLib);

const PERSON = 7891;
const PROJECT = 7891;

interface ColumnRow { table_name: string; data_type: string; character_maximum_length: number; is_nullable: string }

function noteColumns(): Promise<ColumnRow[]> {
  return sequelize.query<ColumnRow>(
    `SELECT table_name, data_type, character_maximum_length, is_nullable
       FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'note'
        AND table_name IN ('worked_times', 'unworked_times')
      ORDER BY table_name`,
    { type: QueryTypes.SELECT }
  );
}

function row(table: string, id: number): Promise<Record<string, unknown>> {
  return sequelize
    .query<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = :id`, { type: QueryTypes.SELECT, replacements: { id } })
    .then((rows) => rows[0]);
}

describe('migration 20261221_01 — the note of worked times and absences (#789)', () => {
  let application: Application;
  const ids = { worked: 0, unworked: 0 };

  before(async function () {
    this.timeout(60000);
    await initDb();
    application = start();
    await User.upsert({ id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' } as any);
    await Person.create({
      id: PERSON, firstName: 'Migración', lastName: '789', enabled: true, mustChargeWorkedTime: true,
      initDate: new Date('2024-01-01'), userId: 'zitadel-sub-01',
    } as any);
    await Project.create({
      id: PROJECT, code: 'M789', name: 'Proyecto 789', type: 'comercial', status: 'activo', priority: 1,
      initDate: new Date(), createdBy: 'zitadel-sub-01',
    } as any);
  });

  after(async () => {
    await up();
    await sequelize.query('DELETE FROM worked_times WHERE person_id = :p', { replacements: { p: PERSON } });
    await sequelize.query('DELETE FROM unworked_times WHERE person_id = :p', { replacements: { p: PERSON } });
    await Person.destroy({ where: { id: PERSON } });
    await Project.destroy({ where: { id: PROJECT } });
    await User.destroy({ where: { id: 'zitadel-sub-01' } });
  });

  it('[789-AC-02] the rows that existed before get no note, with every other column equal', async () => {
    await down();
    (await noteColumns()).should.deepEqual([]);

    const [[worked]] = await sequelize.query(
      `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
       VALUES (:date, 90, :project, :person, now(), now()) RETURNING id`,
      { replacements: { date: dayOffset(0), project: PROJECT, person: PERSON } }
    ) as any;
    const [[unworked]] = await sequelize.query(
      `INSERT INTO unworked_times (date, minutes, reason, person_id, created_at, updated_at)
       VALUES (:date, 60, 'medico', :person, now(), now()) RETURNING id`,
      { replacements: { date: dayOffset(0), person: PERSON } }
    ) as any;
    ids.worked = worked.id;
    ids.unworked = unworked.id;
    const before = { worked: await row('worked_times', ids.worked), unworked: await row('unworked_times', ids.unworked) };

    await up();

    const after = { worked: await row('worked_times', ids.worked), unworked: await row('unworked_times', ids.unworked) };
    after.worked.should.deepEqual({ ...before.worked, note: null });
    after.unworked.should.deepEqual({ ...before.unworked, note: null });
  });

  it('[789-AC-02] the columns are varchar(500), nullable, and running the migration again changes nothing', async () => {
    await up();
    await up();

    (await noteColumns()).should.deepEqual([
      { table_name: 'unworked_times', data_type: 'character varying', character_maximum_length: 500, is_nullable: 'YES' },
      { table_name: 'worked_times', data_type: 'character varying', character_maximum_length: 500, is_nullable: 'YES' },
    ]);
  });

  it('[789-AC-02] a load and an absence that existed before can be edited within their window', async () => {
    const worked = await request(application)
      .patch(`/api/worked-times/${ids.worked}`)
      .set('Authorization', 'Bearer token_01_user')
      .send({ minutes: 120, note: 'Nota agregada después' })
      .expect(200);
    worked.body.should.containDeep({ id: ids.worked, minutes: 120, note: 'Nota agregada después', personId: PERSON });

    const unworked = await request(application)
      .patch(`/api/unworked-times/${ids.unworked}`)
      .set('Authorization', 'Bearer token_01_user')
      .send({ reason: 'tramite', note: 'Trámite' })
      .expect(200);
    unworked.body.should.containDeep({ id: ids.unworked, minutes: 60, reason: 'tramite', note: 'Trámite' });
  });
});
