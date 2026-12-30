import 'should';
import request from 'supertest';
import { Application } from 'express';
import { Objective, ObjectiveActivity, Person, PersonObjective, Project, User } from '@jiku/models';
import { start } from '../mocks/app';
import { dayOffset } from '../helpers/dates';

/**
 * #793 · The start date of a task over HTTP (TAR-01, TAR-07, TAR-37, TAR-E19, TAR-12): the api takes
 * `startDate` on create and edit, core applies the rules, and the list and the detail return it.
 */

const PROJECT = 7930;
const PERSON = 7930;
const USER = 'zitadel-sub-01';
const START_AFTER_FINISH = 'La fecha estimada de finalización no puede ser anterior al inicio';

describe('#793 · the start date of a task (api)', () => {
  let application: Application;

  before(async () => {
    application = start();
    await User.upsert({ id: USER, name: 'User 01', username: 'user01', email: 'user01@mail.com' } as any);
    await Project.create({
      id: PROJECT, code: 'P793', name: 'Proyecto 793', type: 'comercial', status: 'activo', priority: 1,
      initDate: new Date(), createdBy: USER,
    } as any);
    await Person.create({ id: PERSON, firstName: 'Irene', lastName: 'Inicio', enabled: true, initDate: new Date('2026-01-01') } as any);
  });

  after(async () => {
    const tasks = await Objective.findAll({ where: { projectId: PROJECT } });
    const ids = tasks.map((task) => task.id);
    await ObjectiveActivity.destroy({ where: { objectiveId: ids } });
    await PersonObjective.destroy({ where: { objectiveId: ids } });
    await Objective.destroy({ where: { projectId: PROJECT } });
    await Person.destroy({ where: { id: PERSON } });
    await Project.destroy({ where: { id: PROJECT } });
    await User.destroy({ where: { id: USER } });
  });

  const body = (extra: Record<string, unknown> = {}) => ({
    title: 'Tarea 793', state: 'backlog', area: 'desarrollo', priority: 0, projectId: PROJECT, personIds: [PERSON],
    ...extra,
  });
  const create = (extra: Record<string, unknown> = {}) =>
    request(application).post('/api/objectives').set('Authorization', 'Bearer token_01_user').send(body(extra));
  const edit = (id: number, extra: Record<string, unknown>) =>
    request(application).patch(`/api/objectives/${id}`).set('Authorization', 'Bearer token_01_user')
      .send({ title: 'Tarea 793', state: 'backlog', area: 'desarrollo', priority: 0, personIds: [PERSON], ...extra });

  it('[TAR-01] [TAR-37] creates a task with the start date it is sent, and answers it', async () => {
    const response = await create({ startDate: '2026-05-04', estimatedFinishDate: '2026-05-20' }).expect(201);
    response.body.startDate.should.equal('2026-05-04');
    response.body.personIds.should.deepEqual([PERSON]);
  });

  it('[TAR-37] without a start date the task starts on the team\'s current day; with null, without one', async () => {
    (await create().expect(201)).body.startDate.should.equal(dayOffset(0));
    (await create({ startDate: null }).expect(201)).body.should.have.property('startDate', null);
  });

  it('[TAR-37] an integrator that does not send it keeps creating tasks with a past estimated date', async () => {
    const response = await create({ estimatedFinishDate: dayOffset(-5) }).expect(201);
    response.body.should.have.property('startDate', null);
  });

  it('[TAR-37] refuses a start date that is not YYYY-MM-DD, or not a real day', async () => {
    (await create({ startDate: '22/12/2026' }).expect(400)).body.code.should.equal('invalid_fields');
    (await create({ startDate: '2026-02-30' }).expect(400)).body.code.should.equal('invalid_fields');
  });

  it('[TAR-E19] an estimated finish date before the start is refused on create, and nothing is created', async () => {
    const before = await Objective.count({ where: { projectId: PROJECT } });
    const response = await create({ startDate: '2026-05-10', estimatedFinishDate: '2026-05-09' }).expect(400);
    response.body.should.containDeep({ code: 'invalid_fields', message: START_AFTER_FINISH });
    (await Objective.count({ where: { projectId: PROJECT } })).should.equal(before);
  });

  it('[TAR-07] [TAR-37] the edit changes the start date, leaves it when absent and empties it with null', async () => {
    const { body: task } = await create({ startDate: '2026-06-01' }).expect(201);

    await edit(task.id, { startDate: '2026-06-03' }).expect(200);
    (await Objective.findByPk(task.id))!.startDate!.should.equal('2026-06-03');

    await edit(task.id, {}).expect(200);
    (await Objective.findByPk(task.id))!.startDate!.should.equal('2026-06-03');

    await edit(task.id, { startDate: null }).expect(200);
    ((await Objective.findByPk(task.id))!.startDate === null).should.be.true();

    const activity = await ObjectiveActivity.findAll({
      where: { objectiveId: task.id, typeOfActivity: 'startDate' }, order: [['id', 'ASC']],
    });
    activity.map((entry) => [entry.previousValue, entry.newValue, entry.visibilityLevel])
      .should.deepEqual([['2026-06-01', '2026-06-03', 'internal'], ['2026-06-03', '', 'internal']]);
  });

  it('[TAR-E19] an edit that leaves the estimated finish date before the start is refused, and nothing changes', async () => {
    const { body: task } = await create({ startDate: '2026-06-10', estimatedFinishDate: '2026-06-20' }).expect(201);

    const response = await edit(task.id, { title: 'No queda', estimatedFinishDate: '2026-06-09' }).expect(400);
    response.body.should.containDeep({ code: 'invalid_fields', message: START_AFTER_FINISH });

    const stored = (await Objective.findByPk(task.id))!;
    stored.title.should.equal('Tarea 793');
    (stored.estimatedFinishDate as unknown as string).should.equal('2026-06-20');
  });

  it('[TAR-37] the list and the detail return the start date', async () => {
    const { body: task } = await create({ startDate: '2026-07-07' }).expect(201);

    const detail = await request(application).get(`/api/objectives/${task.id}`)
      .set('Authorization', 'Bearer token_01_user').expect(200);
    detail.body.startDate.should.equal('2026-07-07');

    const list = await request(application).get('/api/objectives')
      .query({ projectId: PROJECT, state: 'backlog' })
      .set('Authorization', 'Bearer token_01_user').expect(200);
    const listed = (list.body.objectives ?? list.body).find((item: { id: number }) => item.id === task.id);
    listed.startDate.should.equal('2026-07-07');
  });
});
