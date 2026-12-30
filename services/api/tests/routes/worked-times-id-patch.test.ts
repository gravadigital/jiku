import 'mocha';
import 'should';
import sinon from 'sinon';
import request from 'supertest';
import { Application } from 'express';
import { ErrorCode, failure } from '@jiku/nats-protocol';
import { Objective, Person, Project, Requirement, User, WorkedTime } from '@jiku/models';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';
import { dayOffset } from '../helpers/dates';

/**
 * #789 · PATCH /api/worked-times/:id (HOR-22): the api checks the role, the shape of the body and
 * the path entity, and publishes `worked-times.{id}.edit`; the fake bus runs core's real
 * dispatcher, so ownership, the window, the references and the cap are core's, end to end.
 */
describe('PATCH /api/worked-times/:id', () => {
  let application: Application;
  let taskId: number;

  const patch = (id: number | string, body: object, token = 'token_01_user') =>
    request(application)
      .patch(`/api/worked-times/${id}`)
      .set('Accept', 'application/json')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  /** A worked time of `personId` (1 is token_01_user's, 2 is token_02_user's), created in the database. */
  const load = async (personId: number, extra: object = {}): Promise<number> =>
    (await WorkedTime.create({ date: dayOffset(0), minutes: 60, projectId: 1, personId, ...extra })).id;

  before(async function () {
    this.timeout(30000);
    application = start();
    await User.bulkCreate([
      { id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' },
      { id: 'zitadel-sub-02', name: 'User 02', username: 'user02', email: 'user02@mail.com' },
      { id: 'zitadel-sub-03', name: 'Admin 01', username: 'admin01', email: 'admin01@mail.com' },
    ] as any);
    await Person.bulkCreate([
      { id: 1, firstName: 'Juan', lastName: 'Pérez', enabled: true, mustChargeWorkedTime: true, initDate: new Date('2024-01-01'), userId: 'zitadel-sub-01' },
      { id: 2, firstName: 'Ana', lastName: 'García', enabled: true, mustChargeWorkedTime: true, initDate: new Date('2024-01-01'), userId: 'zitadel-sub-02' },
    ] as any);
    await Project.bulkCreate([
      { id: 1, code: 'ALPHA', name: 'Proyecto Alpha', type: 'comercial', status: 'activo', priority: 5, initDate: new Date(), createdBy: 'zitadel-sub-01' },
      { id: 2, code: 'BETA', name: 'Proyecto Beta', type: 'comercial', status: 'activo', priority: 5, initDate: new Date(), createdBy: 'zitadel-sub-01' },
    ] as any);
    await Requirement.bulkCreate([
      { id: 1, title: 'Req A', description: 'Desc', type: 'funcionalidad', priority: 'sin_prioridad', state: 'desarrollo', projectId: 1, createdBy: 'zitadel-sub-01' },
      { id: 2, title: 'Req B (proyecto 2)', description: 'Desc', type: 'funcionalidad', priority: 'sin_prioridad', state: 'desarrollo', projectId: 2, createdBy: 'zitadel-sub-01' },
    ] as any);
    taskId = (await Objective.create({
      title: 'Objetivo 789', state: 'activo', area: 'desarrollo', priority: 1, projectId: 1, createdBy: 'zitadel-sub-01',
    } as any)).id;
  });

  beforeEach(() => fakeBus.reset());
  afterEach(() => WorkedTime.destroy({ where: {} }));

  after(async () => {
    await Objective.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Person.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  it('[HOR-22] [HOR-23] the owner edits destination, time and note, and gets 200 with the record as the creation answers it', async () => {
    const id = await load(1, { objectiveId: taskId });

    const res = await patch(id, { requirementId: 1, minutes: 150, note: '  Revisión con el cliente  ' }).expect(200);

    res.body.should.containDeep({
      id, minutes: 150, projectId: 1, personId: 1,
      project: { id: 1, name: 'Proyecto Alpha', code: 'ALPHA' },
      objectiveId: null, objective: null,
      requirementId: 1, requirement: { id: 1, title: 'Req A' },
      note: 'Revisión con el cliente',
    });
    Object.keys(res.body).should.deepEqual([
      'id', 'date', 'minutes', 'projectId', 'project', 'objectiveId', 'objective',
      'requirementId', 'requirement', 'note', 'personId', 'createdAt',
    ]);
    // Only the keys of the body travel, and `objectiveId` is not one of them here.
    fakeBus.last!.command.should.equal(`worked-times.${id}.edit`);
    const { actor, ...payload } = fakeBus.last!.payload as any;
    payload.should.deepEqual({ requirementId: 1, minutes: 150, note: '  Revisión con el cliente  ' });
    actor.id.should.equal('zitadel-sub-01');
  });

  it('[HOR-22] `objectiveId` travels as `taskId`, and `null` travels as such', async () => {
    const id = await load(1, { requirementId: 1 });

    const res = await patch(id, { objectiveId: taskId, requirementId: null }).expect(200);

    res.body.objectiveId.should.equal(taskId);
    res.body.objective.should.deepEqual({ id: taskId, title: 'Objetivo 789' });
    (res.body.requirementId === null).should.be.true();
    const { actor: _actor, ...payload } = fakeBus.last!.payload as any;
    payload.should.deepEqual({ taskId, requirementId: null });
  });

  it('[HOR-23] an empty note clears it, and an absent one keeps it', async () => {
    const id = await load(1, { note: 'nota' });

    (await patch(id, { minutes: 90 }).expect(200)).body.note.should.equal('nota');
    const cleared = await patch(id, { note: '' }).expect(200);
    (cleared.body.note === null).should.be.true();
    cleared.body.minutes.should.equal(90);
  });

  it('[HOR-22] a body with nothing to change answers 200 with the record as it was', async () => {
    const id = await load(1);

    const res = await patch(id, {}).expect(200);

    res.body.minutes.should.equal(60);
    fakeBus.sent.should.have.length(1);
  });

  it('[HOR-E10] minutes below 1, a note over 500 characters or an unknown key are 400 invalid_fields, without publishing', async () => {
    const id = await load(1);

    for (const body of [{ minutes: 0 }, { note: 'x'.repeat(501) }, { date: dayOffset(-1) }, { personId: 2 }]) {
      const res = await patch(id, body).expect(400);
      res.body.code.should.equal('invalid_fields', JSON.stringify(body));
      res.body.message.should.startWith('Invalid field - ');
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[HOR-23] [HOR-E10] a note of 500 characters plus surrounding spaces is accepted and stored trimmed', async () => {
    const id = await load(1);

    const res = await patch(id, { note: `   ${'n'.repeat(500)}   ` }).expect(200);

    res.body.note.should.equal('n'.repeat(500));
  });

  it('[GAR-01] a task and a requirement together are 400 invalid_fields, from core', async () => {
    const id = await load(1);

    const res = await patch(id, { objectiveId: taskId, requirementId: 1 }).expect(400);

    res.body.code.should.equal('invalid_fields');
    fakeBus.sent.should.have.length(1);
  });

  it('[HOR-E11] a record that does not exist is 404 worked_time_not_found, without publishing', async () => {
    const res = await patch(987654, { minutes: 30 }).expect(404);

    res.body.should.deepEqual({ code: 'worked_time_not_found', message: 'Registro no encontrado' });
    fakeBus.sent.should.have.length(0);
  });

  it('[HOR-E12] a user editing another person\'s record gets 403 «Solo podés editar tus propios registros»', async () => {
    const id = await load(2, { note: 'de Ana' });

    const res = await patch(id, { minutes: 30, note: 'cambiada' }).expect(403);

    res.body.should.deepEqual({ code: 'access_denied', message: 'Solo podés editar tus propios registros' });
    const row = (await WorkedTime.findByPk(id))!;
    row.minutes.should.equal(60);
    row.note!.should.equal('de Ana');
  });

  it('[HOR-E12] an admin edits another person\'s record', async () => {
    const id = await load(2);

    (await patch(id, { minutes: 30 }, 'token_03_admin').expect(200)).body.minutes.should.equal(30);
  });

  it('[HOR-E13] a record dated outside the window is 400 invalid_date_range with the text of the edit', async () => {
    const id = await load(1, { date: dayOffset(-11) });

    const res = await patch(id, { minutes: 30 }).expect(400);

    res.body.should.deepEqual({
      code: 'invalid_date_range',
      message: 'Solo se pueden editar registros del día actual y los 10 días previos',
    });
  });

  it('[HOR-04] [HOR-E8] the cap counts the day without the edited record, and answers remainingMinutes', async () => {
    const id = await load(1, { minutes: 1000 });
    await load(1, { minutes: 40 });

    (await patch(id, { minutes: 1400 }).expect(200)).body.minutes.should.equal(1400);
    const res = await patch(id, { minutes: 1401 }).expect(400);

    res.body.code.should.equal('daily_limit_exceeded');
    res.body.message.should.equal('Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: 1400');
    res.body.remainingMinutes.should.equal(1400);
  });

  it('[GAR-02] a requirement of another project is 400 requirement_project_mismatch', async () => {
    const id = await load(1);

    const res = await patch(id, { requirementId: 2 }).expect(400);

    res.body.code.should.equal('requirement_project_mismatch');
  });

  it('[HOR-E22] a client user or an identity with no role gets 403 «Access denied» before the body or the record', async () => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      const res = await patch(987654, { minutes: 0 }, token).expect(403);
      res.body.should.deepEqual({ code: 'access_denied', message: 'Access denied' });
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[HOR-E20] without a subscriber the edit is 503 service_unavailable and nothing changes', async () => {
    const id = await load(1);
    fakeBus.failWithNoResponders();

    const res = await patch(id, { minutes: 30 }).expect(503);

    res.body.should.deepEqual({ code: 'service_unavailable', message: 'El servicio no está disponible en este momento' });
    (await WorkedTime.findByPk(id))!.minutes.should.equal(60);
  });

  it('[HOR-E20] when the reply does not arrive in time the edit is 504 gateway_timeout', async () => {
    const id = await load(1);
    fakeBus.failWithTimeout();

    const res = await patch(id, { minutes: 30 }).expect(504);

    res.body.should.deepEqual({ code: 'gateway_timeout', message: 'La operación tardó demasiado' });
  });

  it('[HOR-E19] an unexpected failure in core is 500 internal_error «Internal error»', async () => {
    const id = await load(1);
    fakeBus.replyDefault(failure(ErrorCode.INTERNAL_ERROR, 'Internal error'));

    const res = await patch(id, { minutes: 30 }).expect(500);

    res.body.code.should.equal('internal_error');
    res.body.message.should.equal('Internal error');
  });

  it('[HOR-E19] a failure reading the record is 500 internal_error, without publishing', async () => {
    const stub = sinon.stub(WorkedTime, 'findByPk').rejects(new Error('db down'));
    try {
      const res = await patch(1, { minutes: 30 }).expect(500);
      res.body.should.deepEqual({ code: 'internal_error', message: 'Internal error' });
    } finally {
      stub.restore();
    }
    fakeBus.sent.should.have.length(0);
  });
});
