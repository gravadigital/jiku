import 'mocha';
import 'should';
import { Project, User } from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import { dispatch, dispatchQuery } from '../helpers/dispatch';
import { dayOffset } from '../helpers/dates';
import { getTrustedPublisherId } from '../../src/config';
import { teamToday } from '../../src/commands/projects/calendar-day';

/**
 * #798 · The start date and the estimated close of a project are calendar days (PRY-20, DEC-63),
 * stored as the UTC midnight of the day, through the dispatcher against the real database.
 */

const CREATOR = 'zitadel-sub-calendar-dates';

/** What the api or a person of the bus may send, and the day it is. */
const VALUES: [unknown, string][] = [
  ['2026-03-02', '2026-03-02T00:00:00.000Z'],
  ['2026-03-02T00:00:00.000Z', '2026-03-02T00:00:00.000Z'],
  // The day in UTC, not the one of the offset it was written with.
  ['2026-03-02T22:30:00-03:00', '2026-03-03T00:00:00.000Z'],
  ['2026-03-02T05:00:00+09:00', '2026-03-01T00:00:00.000Z'],
  ['2026-03-02T23:59:59.999Z', '2026-03-02T00:00:00.000Z'],
  // Without an offset it is a time in UTC, whatever the zone of the server.
  ['2026-03-02T23:30:00', '2026-03-02T00:00:00.000Z'],
  ['2026-03-02T00:30', '2026-03-02T00:00:00.000Z'],
  [Date.UTC(2026, 2, 2, 15), '2026-03-02T00:00:00.000Z'],
];

describe('projects · calendar days (#798)', () => {
  const processZone = process.env.TZ;

  before(() => User.create({ id: CREATOR, name: 'Días', username: 'dias-798', email: 'dias-798@mail.com' }));
  afterEach(async () => {
    process.env.TZ = processZone;
    await Project.destroy({ where: { createdBy: CREATOR } });
  });
  after(() => User.destroy({ where: { id: CREATOR } }));

  const create = (extra: Record<string, unknown> = {}) =>
    dispatch<{ id: number }>('projects.new', { creator: CREATOR, name: 'Proyecto 798', code: 'P798', ...extra });

  const datesOf = async (id: number) => {
    const project = (await Project.findByPk(id))!;
    return [project.initDate.toISOString(), project.endDate ? project.endDate.toISOString() : null];
  };

  for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
    it(`[PRY-20] stores the UTC day of what it is sent, at 00:00 UTC, on create and on edit (server in ${zone})`, async () => {
      process.env.TZ = zone;
      for (const [sent, stored] of VALUES) {
        const created = await create({ initDate: sent, endDate: sent });
        created.status.should.equal('success');
        (await datesOf(created.data!.id)).should.deepEqual([stored, stored], `create with ${sent}`);

        const other = await create({ initDate: '2020-01-01' });
        (await dispatch(`projects.${other.data!.id}.edit`, { initDate: sent, endDate: sent })).status.should.equal('success');
        (await datesOf(other.data!.id)).should.deepEqual([stored, stored], `edit with ${sent}`);
      }
    });
  }

  it('[PRY-20] an edit without the dates keeps them, and null empties only the estimated close', async () => {
    const { data } = await create({ initDate: '2026-03-02', endDate: '2026-05-31' });
    const id = data!.id;

    (await dispatch(`projects.${id}.edit`, { name: 'Otro nombre' })).status.should.equal('success');
    (await datesOf(id)).should.deepEqual(['2026-03-02T00:00:00.000Z', '2026-05-31T00:00:00.000Z']);

    (await dispatch(`projects.${id}.edit`, { endDate: null })).status.should.equal('success');
    (await datesOf(id)).should.deepEqual(['2026-03-02T00:00:00.000Z', null]);

    const refused = await dispatch(`projects.${id}.edit`, { initDate: null });
    refused.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
  });

  it('[PRY-08] without state, type or start date it is born in analisis, comercial and on the team\'s current day', async () => {
    const { data } = await create();
    const project = (await Project.findByPk(data!.id))!;
    project.status.should.equal('analisis');
    project.type.should.equal('comercial');
    project.initDate.toISOString().should.equal(`${dayOffset(0)}T00:00:00.000Z`);
    (project.endDate === null).should.be.true();
  });

  it('[PRY-08] the default is the day in the team\'s time zone, not in UTC', () => {
    // 2026-12-03 23:30 in Buenos Aires is 2026-12-04 02:30 UTC, and 11:30 of the 4th in Tokyo.
    const now = new Date('2026-12-04T02:30:00Z');
    teamToday('America/Argentina/Buenos_Aires', now).toISOString().should.equal('2026-12-03T00:00:00.000Z');
    teamToday('UTC', now).toISOString().should.equal('2026-12-04T00:00:00.000Z');
    // 2026-12-03 20:00 UTC is already the 4th in Tokyo.
    teamToday('Asia/Tokyo', new Date('2026-12-03T20:00:00Z')).toISOString().should.equal('2026-12-04T00:00:00.000Z');
  });

  describe('the bus queries', () => {
    // The queries read the caller's stored roles: the default caller is the api's machine user.
    before(() => User.findOrCreate({
      where: { id: getTrustedPublisherId() },
      defaults: { id: getTrustedPublisherId(), name: 'Api', username: 'api-798', email: 'api-798@test.local', roles: ['internal-app'] } as any,
    }));
    after(() => User.destroy({ where: { id: getTrustedPublisherId(), username: 'api-798' } }));

    it('[PRY-20] answer the day at 00:00 UTC, and filter by it', async () => {
      const { data } = await create({ initDate: '2026-03-02T22:30:00-03:00', endDate: '2026-05-31' });
      await create({ initDate: '2026-03-04' });

      const got = await dispatchQuery<Record<string, unknown>>('projects.get', { id: data!.id, include: ['initDate', 'endDate'] });
      got.status.should.equal('success', JSON.stringify(got));
      const { initDate, endDate } = JSON.parse(JSON.stringify(got.data));
      initDate.should.equal('2026-03-03T00:00:00.000Z');
      endDate.should.equal('2026-05-31T00:00:00.000Z');

      const list = await dispatchQuery<{ items: { id: number }[] }>('projects.list', {
        filter: { initDate: { gte: '2026-03-03', lte: '2026-03-03' } },
      });
      list.status.should.equal('success', JSON.stringify(list));
      list.data!.items.map((item) => item.id).should.deepEqual([data!.id]);
    });
  });
});
