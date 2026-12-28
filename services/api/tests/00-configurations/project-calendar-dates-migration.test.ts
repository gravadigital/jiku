import 'mocha';
import 'should';
import { QueryTypes, Sequelize as SequelizeLib } from 'sequelize';
import { join } from 'path';
import { User } from '@jiku/models';
import { initDb } from '../mocks/app';
import { sequelize } from '../../lib/models';

/**
 * `20261228_01_project_calendar_dates` (#798, DEC-64): the start date and the estimated close of the
 * existing projects become calendar days, stored at 00:00 UTC. Applied by hand on the real database,
 * on rows written with raw SQL, once per time zone of the team.
 */

const MIGRATION_PATH = join(__dirname, '../../db-upgrade/migrations', '20261228_01_project_calendar_dates.js');
const USER = 'zitadel-sub-798';
const FIRST_ID = 79800;

type Row = Record<string, unknown>;

/** What was stored, and the day it becomes with the team in each zone. */
interface Case { what: string; stored: string | null; day: string | null }

const ZONES: { zone: string | undefined; cases: Case[] }[] = [
  {
    zone: 'America/Argentina/Buenos_Aires', // UTC-3
    cases: [
      { what: 'a date alone', stored: '2026-03-02T00:00:00.000Z', day: '2026-03-02' },
      { what: 'the midnight of a browser in the zone', stored: '2026-03-02T03:00:00.000Z', day: '2026-03-02' },
      { what: 'the moment of a creation at night', stored: '2026-03-05T02:30:15.123Z', day: '2026-03-04' },
      { what: 'the moment of a creation in the day', stored: '2026-03-05T15:45:10.001Z', day: '2026-03-05' },
      { what: 'a millisecond after 00:00 UTC', stored: '2026-03-05T00:00:00.001Z', day: '2026-03-04' },
      { what: 'no date', stored: null, day: null },
    ],
  },
  {
    zone: 'America/New_York', // UTC-5, UTC-4 in summer
    cases: [
      { what: 'a date alone', stored: '2026-07-01T00:00:00.000Z', day: '2026-07-01' },
      { what: 'a midnight in winter', stored: '2026-01-15T05:00:00.000Z', day: '2026-01-15' },
      { what: 'a midnight in summer', stored: '2026-07-15T04:00:00.000Z', day: '2026-07-15' },
    ],
  },
  {
    zone: 'Asia/Tokyo', // UTC+9
    cases: [
      { what: 'a date alone', stored: '2026-03-02T00:00:00.000Z', day: '2026-03-02' },
      { what: 'the midnight of a browser in the zone', stored: '2026-03-01T15:00:00.000Z', day: '2026-03-02' },
      { what: 'the moment of a creation', stored: '2026-03-05T14:59:59.999Z', day: '2026-03-05' },
    ],
  },
  {
    zone: 'Pacific/Kiritimati', // UTC+14
    cases: [{ what: 'the midnight of a browser in the zone', stored: '2026-02-28T10:00:00.000Z', day: '2026-03-01' }],
  },
  {
    zone: undefined, // the default zone
    cases: [{ what: 'the midnight of a browser in the zone', stored: '2026-03-02T03:00:00.000Z', day: '2026-03-02' }],
  },
  {
    zone: '  ', // blank: the default zone too
    cases: [{ what: 'the midnight of a browser in the zone', stored: '2026-03-02T03:00:00.000Z', day: '2026-03-02' }],
  },
];

describe('migration 20261228_01 — the dates of the projects are calendar days (#798)', () => {
  const teamZone = process.env.JIKU_TIME_ZONE;

  const setZone = (zone: string | undefined) => {
    if (zone === undefined) delete process.env.JIKU_TIME_ZONE;
    else process.env.JIKU_TIME_ZONE = zone;
  };
  // Required when it runs, not when the file loads: a missing migration fails its tests only.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const up = () => require(MIGRATION_PATH).up(sequelize.getQueryInterface(), SequelizeLib);

  const rows = () =>
    sequelize.query<Row>('SELECT * FROM projects WHERE created_by = :user ORDER BY id', {
      type: QueryTypes.SELECT,
      replacements: { user: USER },
    });

  const insert = (id: number, initDate: string, endDate: string | null) =>
    sequelize.query(
      `INSERT INTO projects (id, code, name, type, description, status, init_date, end_date, priority,
                             key_value_pairs, created_by, created_at, updated_at)
       VALUES (:id, 'M798', 'Proyecto viejo', 'comercial', 'Descripción', 'activo', :initDate, :endDate, 3,
               '{"documentacion":"https://d.local"}', :user, '2026-01-10T02:00:00.000Z', '2026-01-11T03:00:00.000Z')`,
      { replacements: { id, initDate, endDate, user: USER } }
    );

  before(async function () {
    this.timeout(60000);
    await initDb();
    await User.upsert({ id: USER, name: 'User 798', username: 'user798', email: 'user798@mail.com' } as any);
  });

  afterEach(async () => {
    setZone(teamZone);
    await sequelize.query('DELETE FROM projects WHERE created_by = :user', { replacements: { user: USER } });
  });

  after(() => User.destroy({ where: { id: USER } }));

  const midnight = (day: string | null) => (day === null ? null : new Date(`${day}T00:00:00.000Z`));

  for (const { zone, cases } of ZONES) {
    it(`[798-AC-01] with the team in ${zone === undefined ? 'the default zone (unset)' : zone.trim() || 'the default zone (blank)'} each date becomes its day at 00:00 UTC, nothing else changes and a second run changes nothing`, async () => {
      setZone(zone);
      let id = FIRST_ID;
      const expected: { what: string; init: Date | null; end: Date | null }[] = [];
      for (const { what, stored, day } of cases) {
        // As the estimated close, with a start that is already a day; and as the start date.
        await insert(id++, '2026-01-01T00:00:00.000Z', stored);
        expected.push({ what: `close: ${what}`, init: midnight('2026-01-01'), end: midnight(day) });
        if (stored !== null) {
          await insert(id++, stored, null);
          expected.push({ what: `start: ${what}`, init: midnight(day), end: null });
        }
      }
      const before = await rows();

      await up();

      const after = await rows();
      after.map((row, index) => ({ what: expected[index].what, init: row.init_date, end: row.end_date }))
        .should.deepEqual(expected);
      after.forEach((row, index) => {
        ({ ...row, init_date: null, end_date: null }).should.deepEqual({ ...before[index], init_date: null, end_date: null });
      });

      await up();
      (await rows()).should.deepEqual(after);
      // Not even with another zone: every date is already a day.
      setZone('Asia/Tokyo');
      await up();
      (await rows()).should.deepEqual(after);
    });
  }

  for (const zone of ['UTC-3', '-03:00', 'Buenos Aires']) {
    it(`[798-AC-01] [ASG-E10] with a time zone the product does not accept («${zone}») it stops, naming the variable, and changes nothing`, async () => {
      setZone(zone);
      await insert(FIRST_ID, '2026-03-02T03:00:00.000Z', null);
      const before = await rows();
      let message = '';
      try {
        await up();
      } catch (error) {
        message = (error as Error).message;
      }
      message.should.containEql('JIKU_TIME_ZONE');
      (await rows()).should.deepEqual(before);
    });
  }
});
