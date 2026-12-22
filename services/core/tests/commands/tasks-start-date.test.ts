import 'mocha';
import 'should';
import { Objective, ObjectiveActivity, Person, PersonObjective, Project, User } from '@jiku/models';
import { DomainEvent, ErrorCode, TaskSnapshot } from '@jiku/nats-protocol';
import { dispatch, dispatchQuery, fakePublisher } from '../helpers/dispatch';
import { dayOffset } from '../helpers/dates';
import { defaultStartDate } from '../../src/commands/tasks/start-date';
import { getTrustedPublisherId } from '../../src/config';

/**
 * #793 · The start date of a task (TAR-37, DEC-53, TAR-E19, TAR-12), through the dispatcher
 * against the real database: `tasks.new`, `tasks.{id}.edit`, the snapshot of the events and the
 * `tasks` query.
 */

const CREATOR = 'zitadel-sub-start-date';
const START_AFTER_FINISH = 'La fecha estimada de finalización no puede ser anterior al inicio';

function published(type: string): DomainEvent<TaskSnapshot> {
  const found = fakePublisher.published.find((p) => (p.payload as { type: string }).type === type);
  if (!found) throw new Error(`No event of type "${type}" was published`);
  return found.payload as DomainEvent<TaskSnapshot>;
}

describe('tasks · start date (#793)', () => {
  let projectId: number;
  let personId: number;

  before(async () => {
    await User.create({ id: CREATOR, name: 'Inicio', username: 'inicio-793', email: 'inicio-793@mail.com' });
    const project = await Project.create({
      name: 'Proyecto 793', code: 'P793', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: CREATOR,
    });
    projectId = project.id;
    const person = await Person.create({
      firstName: 'Irene', lastName: 'Inicio', enabled: true, initDate: new Date('2026-01-01'),
    });
    personId = person.id;
  });

  beforeEach(() => fakePublisher.reset());

  afterEach(async () => {
    await ObjectiveActivity.destroy({ where: {} });
    await PersonObjective.destroy({ where: {} });
    await Objective.destroy({ where: { projectId } });
  });

  after(async () => {
    await Person.destroy({ where: { id: personId } });
    await Project.destroy({ where: { id: projectId } });
    await User.destroy({ where: { id: CREATOR } });
  });

  const create = (extra: Record<string, unknown> = {}) =>
    dispatch<{ id: number }>('tasks.new', {
      creator: CREATOR,
      title: 'Tarea con inicio',
      projectId,
      responsiblePersonIds: [personId],
      ...extra,
    });

  const edit = (id: number, changes: Record<string, unknown>) =>
    dispatch<void>(`tasks.${id}.edit`, { editor: CREATOR, ...changes });

  const startOf = async (id: number) => (await Objective.findByPk(id))!.startDate;

  describe('tasks.new', () => {
    it('[TAR-37] without a start date the task starts on the team\'s current day', async () => {
      const reply = await create();
      reply.status.should.equal('success');
      (await startOf(reply.data!.id))!.should.equal(dayOffset(0));
    });

    it('[TAR-37] keeps the start date it is sent, and none with null', async () => {
      const given = await create({ startDate: '2026-03-04' });
      (await startOf(given.data!.id))!.should.equal('2026-03-04');

      const none = await create({ startDate: null });
      (await startOf(none.data!.id) === null).should.be.true();
    });

    it('[TAR-37] without a start date and with an estimated finish date before today, it gets none', async () => {
      const reply = await create({ estimatedFinishDate: dayOffset(-3) });
      reply.status.should.equal('success');
      (await startOf(reply.data!.id) === null).should.be.true();

      const sameDay = await create({ estimatedFinishDate: dayOffset(0) });
      (await startOf(sameDay.data!.id))!.should.equal(dayOffset(0));
    });

    it('[TAR-37] the default is the day in the team\'s time zone, not in UTC (21:00-24:00 in Buenos Aires)', () => {
      // 2026-12-03 23:30 in Buenos Aires is 2026-12-04 02:30 UTC.
      const now = new Date('2026-12-04T02:30:00Z');
      defaultStartDate(undefined, 'America/Argentina/Buenos_Aires', now)!.should.equal('2026-12-03');
      (defaultStartDate('2026-12-02', 'America/Argentina/Buenos_Aires', now) === null).should.be.true();
      defaultStartDate('2026-12-03', 'America/Argentina/Buenos_Aires', now)!.should.equal('2026-12-03');
    });

    it('[TAR-37] refuses a start date that is not a calendar day YYYY-MM-DD', async () => {
      for (const startDate of ['2026-02-30', '2026-12-22T10:00:00Z', '22/12/2026', 20261222]) {
        const reply = await create({ startDate });
        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      }
      (await Objective.count({ where: { projectId } })).should.equal(0);
    });

    it('[TAR-E19] an estimated finish date before the start is refused and nothing is created', async () => {
      const reply = await create({ startDate: '2026-05-10', estimatedFinishDate: '2026-05-09' });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      reply.errorMessage!.should.equal(START_AFTER_FINISH);
      (await Objective.count({ where: { projectId } })).should.equal(0);
      fakePublisher.published.should.have.length(0);

      const sameDay = await create({ startDate: '2026-05-10', estimatedFinishDate: '2026-05-10' });
      sameDay.status.should.equal('success');
    });

    it('[TAR-37] task.created carries the start date in its snapshot', async () => {
      const reply = await create({ startDate: '2026-04-01', estimatedFinishDate: '2026-04-30' });
      reply.status.should.equal('success');
      // The dispatcher publishes after the commit.
      published('task.created').snapshot.startDate!.should.equal('2026-04-01');
    });
  });

  describe('tasks.{id}.edit', () => {
    it('[TAR-37] absent leaves the start date as it is, a value changes it and null empties it', async () => {
      const { data } = await create({ startDate: '2026-06-01' });
      const id = data!.id;

      (await edit(id, { title: 'Otro título' })).status.should.equal('success');
      (await startOf(id))!.should.equal('2026-06-01');

      (await edit(id, { startDate: '2026-06-05' })).status.should.equal('success');
      (await startOf(id))!.should.equal('2026-06-05');

      (await edit(id, { startDate: null })).status.should.equal('success');
      (await startOf(id) === null).should.be.true();
    });

    it('[TAR-12] a change of the start date leaves an internal entry, also when it is emptied', async () => {
      const { data } = await create({ startDate: '2026-06-01' });
      const id = data!.id;

      await edit(id, { startDate: '2026-06-02' });
      await edit(id, { startDate: '2026-06-02' });
      await edit(id, { startDate: null });

      const entries = await ObjectiveActivity.findAll({
        where: { objectiveId: id, typeOfActivity: 'startDate' },
        order: [['id', 'ASC']],
      });
      entries.map((entry) => [entry.previousValue, entry.newValue, entry.visibilityLevel, entry.changedBy])
        .should.deepEqual([
          ['2026-06-01', '2026-06-02', 'internal', CREATOR],
          ['2026-06-02', '', 'internal', CREATOR],
        ]);
    });

    it('[TAR-E19] the task as it would stay never has an estimated finish date before its start', async () => {
      const { data } = await create({ startDate: '2026-06-10', estimatedFinishDate: '2026-06-20' });
      const id = data!.id;

      // An estimated date before the start it keeps.
      const finish = await edit(id, { estimatedFinishDate: '2026-06-09', title: 'Cambio que no queda' });
      finish.status.should.equal('failure');
      finish.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      finish.errorMessage!.should.equal(START_AFTER_FINISH);

      // A start after the estimated date it keeps.
      const start = await edit(id, { startDate: '2026-06-21' });
      start.errorMessage!.should.equal(START_AFTER_FINISH);

      const task = (await Objective.findByPk(id))!;
      task.title.should.equal('Tarea con inicio');
      task.startDate!.should.equal('2026-06-10');
      (task.estimatedFinishDate as unknown as string).should.equal('2026-06-20');
      (await ObjectiveActivity.count({ where: { objectiveId: id } })).should.equal(0);

      // Both moved together, coherent.
      (await edit(id, { startDate: '2026-07-01', estimatedFinishDate: '2026-07-02' })).status.should.equal('success');
      // Emptying the start leaves any estimated date valid.
      (await edit(id, { startDate: null, estimatedFinishDate: '2026-01-01' })).status.should.equal('success');
    });

    it('[TAR-37] task.updated carries the current start date in its snapshot', async () => {
      const { data } = await create({ startDate: '2026-08-01' });
      fakePublisher.reset();
      await edit(data!.id, { title: 'Título nuevo', startDate: '2026-08-03' });
      published('task.updated').snapshot.startDate!.should.equal('2026-08-03');
    });
  });

  describe('tasks query', () => {
    // The queries read the caller's stored roles: the default caller is the api's machine user.
    before(() => User.findOrCreate({
      where: { id: getTrustedPublisherId() },
      defaults: { id: getTrustedPublisherId(), name: 'Api', username: 'api-793', email: 'api-793@test.local', roles: ['internal-app'] } as any,
    }));
    after(() => User.destroy({ where: { id: getTrustedPublisherId(), username: 'api-793' } }));

    it('[TAR-37] tasks.get exposes the start date and tasks.list filters by it', async () => {
      const { data } = await create({ startDate: '2026-09-15' });
      await create({ startDate: '2026-09-16' });

      const got = await dispatchQuery<Record<string, unknown>>('tasks.get', { id: data!.id });
      got.status.should.equal('success');
      got.data!.startDate!.should.equal('2026-09-15');

      const list = await dispatchQuery<{ items: { id: number; startDate: string }[] }>(
        'tasks.list',
        { filter: { projectId, startDate: '2026-09-15' } },
      );
      list.status.should.equal('success');
      list.data!.items.map((item) => item.id).should.deepEqual([data!.id]);
    });

    it('[TAR-37] tasks.list sorts by the start date, page by page, the tasks without one where PostgreSQL puts NULL', async () => {
      const late = (await create({ startDate: '2026-10-20' })).data!.id;
      const none = (await create({ startDate: null })).data!.id;
      const early = (await create({ startDate: '2026-10-02' })).data!.id;
      const mid = (await create({ startDate: '2026-10-11' })).data!.id;

      type Page = { items: { id: number }[]; page: { cursor?: string } };
      const walk = async (sort: string) => {
        const ids: number[] = [];
        let cursor: string | undefined;
        do {
          const reply = await dispatchQuery<Page>('tasks.list', {
            filter: { projectId }, sort: [sort], page: { limit: 2, ...(cursor ? { cursor } : {}) },
          });
          reply.status.should.equal('success');
          ids.push(...reply.data!.items.map((item) => item.id));
          cursor = reply.data!.page.cursor;
        } while (cursor);
        return ids;
      };
      // PostgreSQL's order of NULL, as every nullable sort of the bus: last ascending, first descending.
      (await walk('startDate')).should.deepEqual([early, mid, late, none]);
      (await walk('-startDate')).should.deepEqual([none, late, mid, early]);
    });
  });
});
