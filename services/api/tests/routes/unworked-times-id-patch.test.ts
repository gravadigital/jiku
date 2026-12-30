import 'mocha';
import 'should';
import sinon from 'sinon';
import request from 'supertest';
import { Application } from 'express';
import { ErrorCode, failure } from '@jiku/nats-protocol';
import { Person, Project, UnworkedTime, User, WorkedTime } from '@jiku/models';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';
import { dayOffset } from '../helpers/dates';

/**
 * #789 · PATCH /api/unworked-times/:id (AUS-11): the api checks the role, the shape, the path entity
 * and the deadline on `created_at` (AUS-06), and publishes `unworked-times.{id}.edit`; ownership and
 * the shared cap are core's, run for real by the fake bus.
 */
describe('PATCH /api/unworked-times/:id', () => {
  let application: Application;

  const patch = (id: number | string, body: object, token = 'token_01_user') =>
    request(application)
      .patch(`/api/unworked-times/${id}`)
      .set('Accept', 'application/json')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  /** An absence of `personId` (1 is token_01_user's, 2 is token_02_user's), created in the database. */
  const absence = async (personId: number, extra: object = {}): Promise<number> =>
    (await UnworkedTime.create({ date: dayOffset(0), minutes: 60, reason: 'otro', personId, ...extra })).id;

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
    await Project.create({
      id: 1, code: 'ALPHA', name: 'Proyecto Alpha', type: 'comercial', status: 'activo', priority: 5,
      initDate: new Date(), createdBy: 'zitadel-sub-01',
    } as any);
  });

  beforeEach(() => fakeBus.reset());
  afterEach(async () => {
    await UnworkedTime.destroy({ where: {} });
    await WorkedTime.destroy({ where: {} });
  });

  after(async () => {
    await Person.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  it('[AUS-11] [AUS-12] the owner edits reason, time and note, and gets 200 with the absence', async () => {
    const id = await absence(1);

    const res = await patch(id, { reason: 'medico', minutes: 120, note: ' Turno médico ' }).expect(200);

    res.body.should.containDeep({ id, date: dayOffset(0), minutes: 120, reason: 'medico', note: 'Turno médico', personId: 1 });
    Object.keys(res.body).should.deepEqual(['id', 'date', 'minutes', 'reason', 'note', 'personId', 'createdAt']);
    fakeBus.last!.command.should.equal(`unworked-times.${id}.edit`);
    const { actor, ...payload } = fakeBus.last!.payload as any;
    payload.should.deepEqual({ reason: 'medico', minutes: 120, note: ' Turno médico ' });
    actor.id.should.equal('zitadel-sub-01');
  });

  it('[AUS-12] null clears the note, and an absent one keeps it', async () => {
    const id = await absence(1, { note: 'nota' });

    (await patch(id, { minutes: 30 }).expect(200)).body.note.should.equal('nota');
    ((await patch(id, { note: null }).expect(200)).body.note === null).should.be.true();
  });

  it('[AUS-E5] minutes below 1, a reason out of the list, a note over 500 characters or an unknown key are 400 invalid_fields', async () => {
    const id = await absence(1);

    for (const body of [{ minutes: 0 }, { reason: 'feriado' }, { note: 'x'.repeat(501) }, { date: dayOffset(-1) }]) {
      const res = await patch(id, body).expect(400);
      res.body.code.should.equal('invalid_fields', JSON.stringify(body));
      res.body.message.should.startWith('Invalid field - ');
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[AUS-E6] an absence that does not exist is 404 unworked_time_not_found, without publishing', async () => {
    const res = await patch(987654, { minutes: 30 }).expect(404);

    res.body.should.deepEqual({ code: 'unworked_time_not_found', message: 'Registro de tiempo no trabajado no encontrado' });
    fakeBus.sent.should.have.length(0);
  });

  it('[AUS-E7] an absence created before the last 10 days is 400 deadline_exceeded with the text of the edit, without publishing', async () => {
    const created = new Date(`${dayOffset(-11)}T00:00:00.000Z`);
    const id = await absence(1, { createdAt: created, updatedAt: created });

    const res = await patch(id, { minutes: 30 }).expect(400);

    res.body.should.deepEqual({
      code: 'deadline_exceeded',
      message: 'Solo se pueden editar registros creados en los últimos 10 días',
    });
    fakeBus.sent.should.have.length(0);
  });

  it('[AUS-11] an absence dated long ago but created today is editable: the deadline is on created_at', async () => {
    const id = await absence(1, { date: dayOffset(-30) });

    (await patch(id, { minutes: 30 }).expect(200)).body.minutes.should.equal(30);
  });

  it('[AUS-E8] a user editing another person\'s absence gets 403 «Solo podés editar tus propios registros»', async () => {
    const id = await absence(2);

    const res = await patch(id, { minutes: 30 }).expect(403);

    res.body.should.deepEqual({ code: 'access_denied', message: 'Solo podés editar tus propios registros' });
    (await UnworkedTime.findByPk(id))!.minutes.should.equal(60);
  });

  it('[AUS-E8] an admin edits another person\'s absence', async () => {
    const id = await absence(2);

    (await patch(id, { reason: 'vacaciones' }, 'token_03_admin').expect(200)).body.reason.should.equal('vacaciones');
  });

  it('[AUS-04] [AUS-E4] the shared cap counts worked time and the other absences without this one', async () => {
    await WorkedTime.create({ date: dayOffset(0), minutes: 1000, projectId: 1, personId: 1 } as any);
    await absence(1, { minutes: 40 });
    const id = await absence(1, { minutes: 300 });

    (await patch(id, { minutes: 400 }).expect(200)).body.minutes.should.equal(400);
    const res = await patch(id, { minutes: 401 }).expect(400);

    res.body.code.should.equal('daily_limit_exceeded');
    res.body.message.should.equal('Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: 400');
    res.body.remainingMinutes.should.equal(400);
  });

  it('[AUS-E14] a client user or an identity with no role gets 403 «Access denied» before the body or the absence', async () => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      const res = await patch(987654, { reason: 'x' }, token).expect(403);
      res.body.should.deepEqual({ code: 'access_denied', message: 'Access denied' });
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[AUS-E11] without a subscriber the edit is 503 service_unavailable', async () => {
    const id = await absence(1);
    fakeBus.failWithNoResponders();

    const res = await patch(id, { minutes: 30 }).expect(503);

    res.body.should.deepEqual({ code: 'service_unavailable', message: 'El servicio no está disponible en este momento' });
    (await UnworkedTime.findByPk(id))!.minutes.should.equal(60);
  });

  it('[AUS-E11] when the reply does not arrive in time the edit is 504 gateway_timeout', async () => {
    const id = await absence(1);
    fakeBus.failWithTimeout();

    const res = await patch(id, { minutes: 30 }).expect(504);

    res.body.should.deepEqual({ code: 'gateway_timeout', message: 'La operación tardó demasiado' });
  });

  it('[AUS-E10] an unexpected failure in core is 500 internal_error «Internal error»', async () => {
    const id = await absence(1);
    fakeBus.replyDefault(failure(ErrorCode.INTERNAL_ERROR, 'Internal error'));

    const res = await patch(id, { minutes: 30 }).expect(500);

    res.body.code.should.equal('internal_error');
    res.body.message.should.equal('Internal error');
  });

  it('[AUS-E10] a failure reading the absence is 500 internal_error, without publishing', async () => {
    const stub = sinon.stub(UnworkedTime, 'findByPk').rejects(new Error('db down'));
    try {
      const res = await patch(1, { minutes: 30 }).expect(500);
      res.body.should.deepEqual({ code: 'internal_error', message: 'Internal error' });
    } finally {
      stub.restore();
    }
    fakeBus.sent.should.have.length(0);
  });
});
