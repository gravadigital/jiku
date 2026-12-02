import 'mocha';
import 'should';
import * as sinon from 'sinon';
import { Person, Project, User, WorkedTime } from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import { isWithinSubmissionWindow } from '../../src/commands/times/window';
import { dayIn } from '../../src/commands/times/week';
import { dispatch } from '../helpers/dispatch';

/**
 * #708 (DEC-31, HOR-03): the load window counts «el día actual» in the team time zone
 * (`JIKU_TIME_ZONE`, default `America/Argentina/Buenos_Aires`), not in UTC.
 *
 * The clock is fixed with sinon (only `Date`, so the database driver's timers keep running) at
 * 22:00 in Buenos Aires, when UTC is already the next day: before #708 the window accepted
 * tomorrow's date and refused the oldest day of the team's window.
 */
const OWNER = 'sub-708-owner';
const ANA = 'sub-708-ana';
const BA = 'America/Argentina/Buenos_Aires';

describe('#708 · the load window in the team time zone', () => {
  let clock: sinon.SinonFakeTimers | undefined;
  let projectId: number;

  before(async () => {
    await User.bulkCreate([
      { id: OWNER, name: 'Owner', username: '708-owner', email: '708-owner@t.local' },
      { id: ANA, name: 'Ana', username: '708-ana', email: '708-ana@t.local', roles: ['user'] },
    ]);
    const project = await Project.create({
      name: 'Proyecto 708', code: 'P708', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: OWNER,
    });
    projectId = project.id;
    await Person.create({
      firstName: 'Ana', lastName: '708', enabled: true, initDate: new Date('2026-01-01'), userId: ANA,
    });
  });

  afterEach(async () => {
    clock?.restore();
    clock = undefined;
    await WorkedTime.destroy({ where: { projectId } });
  });

  after(async () => {
    await Person.destroy({ where: { userId: ANA } });
    await Project.destroy({ where: { id: projectId } });
    await User.destroy({ where: { id: [OWNER, ANA] } });
  });

  function at(instant: string) {
    clock = sinon.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });
  }

  const create = (date: string) =>
    dispatch('worked-times.new', { actor: { id: ANA, roles: ['user'] }, date, minutes: 30, projectId });

  it('[HOR-03] [708-AC-01] [NFR-12] at 22:00 in Buenos Aires (next day in UTC) tomorrow is refused and today − 10 is accepted', async () => {
    // Thursday 2026-12-03 22:00 in Buenos Aires = Friday 2026-12-04 01:00 UTC.
    at('2026-12-04T01:00:00Z');

    const tomorrow = await create('2026-12-04');
    tomorrow.status.should.equal('failure');
    tomorrow.errorCode!.should.equal(ErrorCode.INVALID_DATE_RANGE);

    (await create('2026-12-03')).status.should.equal('success');
    (await create('2026-11-23')).status.should.equal('success');

    const eleven = await create('2026-11-22');
    eleven.status.should.equal('failure');
    eleven.errorCode!.should.equal(ErrorCode.INVALID_DATE_RANGE);
  });

  it('[HOR-03] [HOR-06] [708-AC-01] at 23:59 in Buenos Aires an entry of today − 10 can still be deleted', async () => {
    at('2026-12-03T15:00:00Z');
    const created = await create('2026-11-23');
    created.status.should.equal('success');
    const row = await WorkedTime.findOne({ where: { projectId } });

    // Thursday 23:59 in Buenos Aires: UTC would put the edge at 2026-11-24 and refuse it.
    clock!.restore();
    at('2026-12-04T02:59:00Z');
    const deleted = await dispatch('worked-times.' + row!.id + '.delete', { actor: { id: ANA, roles: ['user'] } });
    deleted.status.should.equal('success');
  });

  it('[HOR-03] at 00:00 in Buenos Aires the window moves to the new day', async () => {
    at('2026-12-04T03:00:00Z');
    (await create('2026-12-04')).status.should.equal('success');
    (await create('2026-11-23')).status.should.equal('failure');
  });

  it('[HOR-03] the window is computed in the given zone, not in the process time zone', () => {
    const now = new Date('2026-12-04T01:00:00Z');
    dayIn(now, BA).should.equal('2026-12-03');
    dayIn(now, 'UTC').should.equal('2026-12-04');
    isWithinSubmissionWindow('2026-12-04', BA, now).should.be.false();
    isWithinSubmissionWindow('2026-12-04', 'UTC', now).should.be.true();
    isWithinSubmissionWindow(new Date('2026-11-23T00:00:00Z'), BA, now).should.be.true();
    isWithinSubmissionWindow(new Date('2026-11-23T00:00:00Z'), 'UTC', now).should.be.false();
  });
});
