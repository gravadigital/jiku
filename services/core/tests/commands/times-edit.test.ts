import 'mocha';
import 'should';
import sinon from 'sinon';
import {
  Objective, Person, Project, Requirement, UnworkedTime, User, WorkedTime,
} from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import logger from '../../src/logger';
import { dispatch } from '../helpers/dispatch';
import { dayOffset } from '../helpers/dates';

/**
 * #789 — editing a worked time and an absence (`worked-times.{id}.edit`, `unworked-times.{id}.edit`)
 * and the optional note of both `.new` commands.
 *
 * Through `dispatch()`, the real dispatcher with its transaction, on the real database, as
 * `times-rules.test.ts`. The three channels are the same:
 *
 *   envelope -> `actor` inside the payload, from the trusted publisher
 *   direct   -> `dispatch(cmd, payload, SUB)`: the identity comes from the subject
 *   exempt   -> the trusted publisher without `actor`
 */

const ANA = 'sub-789-ana';
const BETO = 'sub-789-beto';
const OWNER = 'sub-789-owner';

const OVER_CAP =
  'Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: ';

describe('#789 · editing worked times and absences, and their note', () => {
  let projectId: number;
  let otherProjectId: number;
  let taskId: number;
  let requirementId: number;
  let otherRequirementId: number;
  let otherProjectRequirementId: number;
  /** Ana's Person (`user`). */
  let P_ANA: number;
  /** Beto's Person (`admin`). */
  let P_BETO: number;

  const ana = { id: ANA, roles: ['user'] };
  const beto = { id: BETO, roles: ['admin'] };

  before(async () => {
    await User.bulkCreate([
      { id: OWNER, name: 'Owner', username: '789-owner', email: '789-owner@t.local' },
      { id: ANA, name: 'Ana', username: '789-ana', email: '789-ana@t.local', roles: ['user'] },
      { id: BETO, name: 'Beto', username: '789-beto', email: '789-beto@t.local', roles: ['admin'] },
    ]);

    projectId = (await Project.create({
      name: 'Proyecto 789', code: 'P789A', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: OWNER,
    })).id;
    otherProjectId = (await Project.create({
      name: 'Otro 789', code: 'P789B', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: OWNER,
    })).id;
    taskId = (await Objective.create({
      title: 'Task 789', state: 'backlog', area: 'desarrollo', priority: 0,
      projectId, createdBy: OWNER,
    })).id;
    requirementId = (await Requirement.create({
      title: 'Req 789', description: 'x', projectId, createdBy: OWNER,
    })).id;
    otherRequirementId = (await Requirement.create({
      title: 'Req 789 bis', description: 'x', projectId, createdBy: OWNER,
    })).id;
    otherProjectRequirementId = (await Requirement.create({
      title: 'Req ajeno 789', description: 'x', projectId: otherProjectId, createdBy: OWNER,
    })).id;

    P_ANA = (await Person.create({
      firstName: 'Ana', lastName: '789', enabled: true, initDate: new Date('2026-01-01'), userId: ANA,
    })).id;
    P_BETO = (await Person.create({
      firstName: 'Beto', lastName: '789', enabled: true, initDate: new Date('2026-01-01'), userId: BETO,
    })).id;
  });

  afterEach(async () => {
    await WorkedTime.destroy({ where: { personId: [P_ANA, P_BETO] } });
    await UnworkedTime.destroy({ where: { personId: [P_ANA, P_BETO] } });
  });

  after(async () => {
    await Objective.destroy({ where: { id: taskId } });
    await Requirement.destroy({ where: { id: [requirementId, otherRequirementId, otherProjectRequirementId] } });
    await Person.destroy({ where: { id: [P_ANA, P_BETO] } });
    await Project.destroy({ where: { id: [projectId, otherProjectId] } });
    await User.destroy({ where: { id: [OWNER, ANA, BETO] } });
  });

  /**
   * Makes every call to `model.sum` wait until `parties` of them have read, so concurrent commands
   * all read the day's total before any of them writes: the interleaving that HOR-E18 / AUS-E9
   * describe, without depending on timing. Restore the returned stub.
   */
  function barrierOnSum(model: typeof WorkedTime | typeof UnworkedTime, parties: number): sinon.SinonStub {
    const original = model.sum.bind(model);
    let arrived = 0;
    let release!: () => void;
    const allRead = new Promise<void>((resolve) => { release = resolve; });
    return sinon.stub(model, 'sum').callsFake(async (...args: unknown[]) => {
      const result = await (original as any)(...args);
      arrived += 1;
      if (arrived >= parties) release();
      await allRead;
      return result;
    });
  }

  /** A worked time of `personId` on `date`, created straight in the database. */
  async function worked(personId: number, minutes = 60, date = dayOffset(0), extra: object = {}): Promise<number> {
    return (await WorkedTime.create({ date, minutes, projectId, personId, ...extra })).id;
  }

  /** An absence of `personId` on `date`, created straight in the database. */
  async function absence(personId: number, minutes = 60, date = dayOffset(0)): Promise<number> {
    return (await UnworkedTime.create({ date, minutes, reason: 'otro', personId })).id;
  }

  // ==========================================================================================
  // The note on creation (HOR-23, AUS-12)
  // ==========================================================================================

  describe('the note of `worked-times.new` and `unworked-times.new`', () => {
    it('[HOR-23] a worked time keeps its note without the leading and trailing spaces', async () => {
      const reply = await dispatch<{ id: number }>('worked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, projectId, note: '  Revisión del alcance  ',
      });

      reply.status.should.equal('success');
      (await WorkedTime.findByPk(reply.data!.id))!.note!.should.equal('Revisión del alcance');
    });

    it('[HOR-23] an empty or blank note, a null one or none at all is stored as «sin nota» (NULL)', async () => {
      for (const note of ['', '   ', null, undefined]) {
        const reply = await dispatch<{ id: number }>('worked-times.new', {
          actor: ana, date: dayOffset(0), minutes: 10, projectId, ...(note === undefined ? {} : { note }),
        });
        reply.status.should.equal('success', String(note));
        ((await WorkedTime.findByPk(reply.data!.id))!.note === null).should.be.true(String(note));
      }
    });

    it('[HOR-23] [HOR-E10] a note of 500 characters after trimming is accepted; 501 is invalid_fields', async () => {
      const ok = await dispatch('worked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 10, projectId, note: `  ${'a'.repeat(500)}  `,
      });
      ok.status.should.equal('success');

      const tooLong = await dispatch('worked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 10, projectId, note: 'a'.repeat(501),
      });
      tooLong.status.should.equal('failure');
      tooLong.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      (await WorkedTime.count({ where: { personId: P_ANA } })).should.equal(1);
    });

    it('[AUS-12] an absence keeps its note trimmed, a blank one is NULL, and 501 characters are invalid_fields', async () => {
      const kept = await dispatch<{ id: number }>('unworked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, reason: 'medico', personId: P_ANA, note: ' Turno médico ',
      });
      kept.status.should.equal('success');
      (await UnworkedTime.findByPk(kept.data!.id))!.note!.should.equal('Turno médico');

      const blank = await dispatch<{ id: number }>('unworked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, reason: 'otro', personId: P_ANA, note: '  ',
      });
      ((await UnworkedTime.findByPk(blank.data!.id))!.note === null).should.be.true();

      const tooLong = await dispatch('unworked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, reason: 'otro', personId: P_ANA, note: 'a'.repeat(501),
      });
      tooLong.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    });

    it('[AUS-12] a note that is not a string is invalid_fields', async () => {
      const reply = await dispatch('unworked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, reason: 'otro', personId: P_ANA, note: 42,
      });
      reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    });
  });

  // ==========================================================================================
  // worked-times.{id}.edit (HOR-22)
  // ==========================================================================================

  describe('`worked-times.{id}.edit`', () => {
    it('[HOR-22] [HOR-23] the owner edits the destination, the minutes and the note of a load', async () => {
      const id = await worked(P_ANA, 60, dayOffset(0), { objectiveId: taskId, note: 'antes' });

      const reply = await dispatch<{ id: number }>(`worked-times.${id}.edit`, {
        actor: ana, requirementId, minutes: 150, note: '  después  ',
      });

      reply.status.should.equal('success');
      reply.data!.should.deepEqual({ id });
      const row = (await WorkedTime.findByPk(id))!;
      row.projectId.should.equal(projectId);
      (row.objectiveId === null).should.be.true('the task goes: the destination is replaced as a whole');
      row.requirementId!.should.equal(requirementId);
      row.minutes.should.equal(150);
      row.note!.should.equal('después');
      row.personId.should.equal(P_ANA);
    });

    it('[HOR-22] a change of project with no task or requirement leaves the load on the project alone', async () => {
      const id = await worked(P_ANA, 60, dayOffset(0), { requirementId });

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, projectId: otherProjectId });

      reply.status.should.equal('success');
      const row = (await WorkedTime.findByPk(id))!;
      row.projectId.should.equal(otherProjectId);
      (row.requirementId === null).should.be.true();
      row.minutes.should.equal(60);
    });

    it('[HOR-22] the day and the person cannot be edited: `date` and `personId` are unknown keys', async () => {
      const id = await worked(P_ANA);

      for (const body of [{ date: dayOffset(-1) }, { personId: P_BETO }]) {
        const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, ...body });
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS, JSON.stringify(body));
      }
      const row = (await WorkedTime.findByPk(id))!;
      row.personId.should.equal(P_ANA);
    });

    it('[HOR-23] only the note: absent keeps it, null or blank clears it, and nothing else moves', async () => {
      const id = await worked(P_ANA, 90, dayOffset(0), { objectiveId: taskId, note: 'nota' });

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 100 })).status.should.equal('success');
      (await WorkedTime.findByPk(id))!.note!.should.equal('nota');

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, note: '   ' })).status.should.equal('success');
      let row = (await WorkedTime.findByPk(id))!;
      (row.note === null).should.be.true();
      row.objectiveId.should.equal(taskId);
      row.minutes.should.equal(100);

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, note: 'otra' })).status.should.equal('success');
      (await dispatch(`worked-times.${id}.edit`, { actor: ana, note: null })).status.should.equal('success');
      row = (await WorkedTime.findByPk(id))!;
      (row.note === null).should.be.true();
    });

    it('[HOR-22] an edit with nothing to change answers success and leaves the record as it was', async () => {
      const id = await worked(P_ANA, 45);

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana });

      reply.status.should.equal('success');
      (await WorkedTime.findByPk(id))!.minutes.should.equal(45);
    });

    it('[HOR-E10] minutes below 1 or a note over 500 characters are invalid_fields', async () => {
      const id = await worked(P_ANA);

      for (const body of [{ minutes: 0 }, { minutes: 1.5 }, { note: 'x'.repeat(501) }]) {
        const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, ...body });
        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS, JSON.stringify(body));
      }
      (await WorkedTime.findByPk(id))!.minutes.should.equal(60);
    });

    it('[GAR-01] [HOR-E9] a task and a requirement together are invalid_fields before reading the database', async () => {
      const spy = sinon.spy(WorkedTime, 'findByPk');
      try {
        // An id that does not exist: the answer is still invalid_fields, not worked_time_not_found.
        const reply = await dispatch('worked-times.999999.edit', { actor: ana, taskId, requirementId });

        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
        spy.called.should.be.false();
      } finally {
        spy.restore();
      }
    });

    it('[GAR-01] an explicit null is «none», not a value: a task with `requirementId: null` is accepted', async () => {
      const id = await worked(P_ANA, 60, dayOffset(0), { requirementId });

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, taskId, requirementId: null });

      reply.status.should.equal('success');
      const row = (await WorkedTime.findByPk(id))!;
      row.objectiveId.should.equal(taskId);
      (row.requirementId === null).should.be.true();
    });

    it('[HOR-E11] a record that does not exist is worked_time_not_found', async () => {
      const reply = await dispatch('worked-times.999999.edit', { actor: ana, minutes: 30 });

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.WORKED_TIME_NOT_FOUND);
    });

    it('[HOR-E12] [CON-18] [INV-05] a caller without admin cannot edit another person\'s record, with the envelope', async () => {
      const id = await worked(P_BETO, 60, dayOffset(0), { note: 'de Beto' });

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 30, note: 'cambiada' });

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal('Solo podés editar tus propios registros');
      const row = (await WorkedTime.findByPk(id))!;
      row.minutes.should.equal(60);
      row.note!.should.equal('de Beto');
    });

    it('[HOR-E12] [CON-18] [CON-E10] [INV-05] a connector without admin publishing directly cannot edit another person\'s record', async () => {
      const id = await worked(P_BETO);

      const reply = await dispatch(`worked-times.${id}.edit`, { minutes: 30 }, ANA);

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal('Solo podés editar tus propios registros');
      (await WorkedTime.findByPk(id))!.minutes.should.equal(60);
    });

    it('[CON-18] a person publishing directly edits their own record', async () => {
      const id = await worked(P_ANA);

      const reply = await dispatch(`worked-times.${id}.edit`, { minutes: 30 }, ANA);

      reply.status.should.equal('success');
      (await WorkedTime.findByPk(id))!.minutes.should.equal(30);
    });

    it('[INV-05] an admin edits another person\'s record, by the envelope and directly', async () => {
      const id = await worked(P_ANA);

      (await dispatch(`worked-times.${id}.edit`, { actor: beto, minutes: 70 })).status.should.equal('success');
      (await dispatch(`worked-times.${id}.edit`, { minutes: 80 }, BETO)).status.should.equal('success');
      (await WorkedTime.findByPk(id))!.minutes.should.equal(80);
    });

    it('[HOR-E12] ownership comes before the window and the references: another person\'s old record is access_denied', async () => {
      const id = await worked(P_BETO, 60, dayOffset(-11));

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, projectId: 999999 });

      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
    });

    it('[HOR-E13] [GAR-06] a record dated outside the window cannot be edited, by any role', async () => {
      const id = await worked(P_ANA, 60, dayOffset(-11));

      for (const actor of [ana, beto]) {
        const reply = await dispatch(`worked-times.${id}.edit`, { actor, minutes: 30 });
        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_DATE_RANGE);
        reply.errorMessage!.should.equal('Solo se pueden editar registros del día actual y los 10 días previos');
      }
      (await WorkedTime.findByPk(id))!.minutes.should.equal(60);
    });

    it('[GAR-06] the lower edge of the window (today − 10) can be edited', async () => {
      const id = await worked(P_ANA, 60, dayOffset(-10));

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 30 })).status.should.equal('success');
    });

    it('[GAR-02] a requirement of another project is requirement_project_mismatch', async () => {
      const id = await worked(P_ANA);

      const reply = await dispatch(`worked-times.${id}.edit`, { actor: ana, requirementId: otherProjectRequirementId });

      reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_PROJECT_MISMATCH);
      reply.errorMessage!.should.equal('El requisito no pertenece al proyecto indicado');
      ((await WorkedTime.findByPk(id))!.requirementId === null).should.be.true();
    });

    it('[GAR-02] the requirement is compared with the NEW project: moving it with its own requirement is accepted', async () => {
      const id = await worked(P_ANA, 60, dayOffset(0), { requirementId });

      const mismatch = await dispatch(`worked-times.${id}.edit`, { actor: ana, projectId: otherProjectId, requirementId });
      mismatch.errorCode!.should.equal(ErrorCode.REQUIREMENT_PROJECT_MISMATCH);

      const ok = await dispatch(`worked-times.${id}.edit`, {
        actor: ana, projectId: otherProjectId, requirementId: otherProjectRequirementId,
      });
      ok.status.should.equal('success');
      (await WorkedTime.findByPk(id))!.requirementId!.should.equal(otherProjectRequirementId);
    });

    it('[HOR-22] a project, a task or a requirement that does not exist answers the codes of creation', async () => {
      const id = await worked(P_ANA);

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, projectId: 999999 }))
        .errorCode!.should.equal(ErrorCode.PROJECT_NOT_FOUND);
      (await dispatch(`worked-times.${id}.edit`, { actor: ana, taskId: 999999 }))
        .errorCode!.should.equal(ErrorCode.OBJECTIVE_NOT_FOUND);
      (await dispatch(`worked-times.${id}.edit`, { actor: ana, requirementId: 999999 }))
        .errorCode!.should.equal(ErrorCode.REQUIREMENT_NOT_FOUND);
    });

    it('[HOR-04] [HOR-E8] [GAR-03] the cap counts the day without the edited record', async () => {
      const id = await worked(P_ANA, 1000);
      await worked(P_ANA, 40);

      // 40 + 1400 = 1440: the 1000 the record had are not counted.
      (await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 1400 })).status.should.equal('success');

      const over = await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 1401 });
      over.status.should.equal('failure');
      over.errorCode!.should.equal(ErrorCode.DAILY_LIMIT_EXCEEDED);
      over.errorMessage!.should.equal(`${OVER_CAP}1400`);
      over.errorDetails!.should.deepEqual({ remainingMinutes: 1400 });
      (await WorkedTime.findByPk(id))!.minutes.should.equal(1400);
    });

    it('[HOR-04] [GAR-03] an edit without minutes is held to the cap with the minutes the record has, as the screen\'s edit', async () => {
      const id = await worked(P_ANA, 800);
      await worked(P_ANA, 800); // 1600 on the day, as two concurrent loads leave it (HOR-E18)

      const noteOnly = await dispatch(`worked-times.${id}.edit`, { actor: ana, note: 'Revisión' });
      noteOnly.errorCode!.should.equal(ErrorCode.DAILY_LIMIT_EXCEEDED);
      noteOnly.errorDetails!.should.deepEqual({ remainingMinutes: 640 });
      const withSame = await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 800, note: 'Revisión' });
      withSame.errorCode!.should.equal(ErrorCode.DAILY_LIMIT_EXCEEDED);
      ((await WorkedTime.findByPk(id))!.note === null).should.be.true();

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 640, note: 'Revisión' }))
        .status.should.equal('success');
    });

    it('[HOR-04] the cap of worked time does not count absences', async () => {
      const id = await worked(P_ANA, 60);
      await absence(P_ANA, 800);

      (await dispatch(`worked-times.${id}.edit`, { actor: ana, minutes: 1440 })).status.should.equal('success');
    });

    it('[HOR-E18] [GAR-03] two concurrent edits of the same person and day that together go over the cap are both saved', async () => {
      const first = await worked(P_ANA, 600);
      const second = await worked(P_ANA, 600);

      // Both edits read the day (600 + 800 = 1400 each) before either writes.
      const barrier = barrierOnSum(WorkedTime, 2);
      let replies;
      try {
        replies = await Promise.all([
          dispatch(`worked-times.${first}.edit`, { actor: ana, minutes: 800 }),
          dispatch(`worked-times.${second}.edit`, { actor: ana, minutes: 800 }),
        ]);
      } finally {
        barrier.restore();
      }

      replies.map((reply) => reply.status).should.deepEqual(['success', 'success']);
      (await WorkedTime.sum('minutes', { where: { personId: P_ANA } })).should.equal(1600);
    });
  });

  // ==========================================================================================
  // unworked-times.{id}.edit (AUS-11)
  // ==========================================================================================

  describe('`unworked-times.{id}.edit`', () => {
    it('[AUS-11] [AUS-12] the owner edits the reason, the minutes and the note of an absence', async () => {
      const id = await absence(P_ANA, 60);

      const reply = await dispatch<{ id: number }>(`unworked-times.${id}.edit`, {
        actor: ana, reason: 'medico', minutes: 120, note: ' Turno ',
      });

      reply.status.should.equal('success');
      reply.data!.should.deepEqual({ id });
      const row = (await UnworkedTime.findByPk(id))!;
      row.reason.should.equal('medico');
      row.minutes.should.equal(120);
      row.note!.should.equal('Turno');
      row.personId.should.equal(P_ANA);
    });

    it('[AUS-12] absent keeps the note, null or blank clears it', async () => {
      const id = await absence(P_ANA);
      await dispatch(`unworked-times.${id}.edit`, { actor: ana, note: 'nota' });

      await dispatch(`unworked-times.${id}.edit`, { actor: ana, minutes: 30 });
      (await UnworkedTime.findByPk(id))!.note!.should.equal('nota');

      await dispatch(`unworked-times.${id}.edit`, { actor: ana, note: '' });
      ((await UnworkedTime.findByPk(id))!.note === null).should.be.true();
    });

    it('[AUS-11] the day and the person cannot be edited: `date` and `personId` are unknown keys', async () => {
      const id = await absence(P_ANA);

      for (const body of [{ date: dayOffset(-1) }, { personId: P_BETO }]) {
        (await dispatch(`unworked-times.${id}.edit`, { actor: ana, ...body }))
          .errorCode!.should.equal(ErrorCode.INVALID_FIELDS, JSON.stringify(body));
      }
    });

    it('[AUS-E5] minutes below 1, a reason out of the list or a note over 500 characters are invalid_fields', async () => {
      const id = await absence(P_ANA);

      for (const body of [{ minutes: 0 }, { reason: 'feriado' }, { note: 'x'.repeat(501) }]) {
        const reply = await dispatch(`unworked-times.${id}.edit`, { actor: ana, ...body });
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS, JSON.stringify(body));
      }
    });

    it('[AUS-E6] an absence that does not exist is unworked_time_not_found', async () => {
      const reply = await dispatch('unworked-times.999999.edit', { actor: ana, minutes: 30 });

      reply.errorCode!.should.equal(ErrorCode.UNWORKED_TIME_NOT_FOUND);
    });

    it('[AUS-E8] [CON-18] [INV-05] a caller without admin cannot edit another person\'s absence, with the envelope', async () => {
      const id = await absence(P_BETO);

      const reply = await dispatch(`unworked-times.${id}.edit`, { actor: ana, minutes: 30 });

      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal('Solo podés editar tus propios registros');
      (await UnworkedTime.findByPk(id))!.minutes.should.equal(60);
    });

    it('[AUS-E8] [CON-18] [CON-E10] [INV-05] a connector without admin publishing directly cannot edit another person\'s absence', async () => {
      const id = await absence(P_BETO);

      const reply = await dispatch(`unworked-times.${id}.edit`, { minutes: 30 }, ANA);

      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      (await UnworkedTime.findByPk(id))!.minutes.should.equal(60);
    });

    it('[INV-05] an admin edits another person\'s absence', async () => {
      const id = await absence(P_ANA);

      (await dispatch(`unworked-times.${id}.edit`, { actor: beto, reason: 'vacaciones' })).status.should.equal('success');
      (await UnworkedTime.findByPk(id))!.reason.should.equal('vacaciones');
    });

    it('[AUS-11] core applies no date window to an absence: the api applies the deadline on created_at', async () => {
      const id = await absence(P_ANA, 60, dayOffset(-30));

      (await dispatch(`unworked-times.${id}.edit`, { actor: ana, minutes: 30 })).status.should.equal('success');
    });

    it('[AUS-04] [GAR-04] an edit without minutes is held to the shared cap with the minutes the absence has', async () => {
      const id = await absence(P_ANA, 600);
      await worked(P_ANA, 900); // 1500 on the day, as two concurrent loads leave it

      const reasonOnly = await dispatch(`unworked-times.${id}.edit`, { actor: ana, reason: 'medico' });
      reasonOnly.errorCode!.should.equal(ErrorCode.DAILY_LIMIT_EXCEEDED);
      reasonOnly.errorDetails!.should.deepEqual({ remainingMinutes: 540 });
      (await UnworkedTime.findByPk(id))!.reason.should.equal('otro');
    });

    it('[AUS-04] [AUS-E4] [GAR-04] [INV-04] the shared cap counts worked time and the other absences, without this one', async () => {
      await worked(P_ANA, 1000);
      await absence(P_ANA, 40);
      const id = await absence(P_ANA, 300);

      // 1000 + 40 + 400 = 1440: the 300 the absence had are not counted.
      (await dispatch(`unworked-times.${id}.edit`, { actor: ana, minutes: 400 })).status.should.equal('success');

      const over = await dispatch(`unworked-times.${id}.edit`, { actor: ana, minutes: 401 });
      over.errorCode!.should.equal(ErrorCode.DAILY_LIMIT_EXCEEDED);
      over.errorMessage!.should.equal(`${OVER_CAP}400`);
      over.errorDetails!.should.deepEqual({ remainingMinutes: 400 });
      (await UnworkedTime.findByPk(id))!.minutes.should.equal(400);
    });

    it('[AUS-E9] [GAR-04] two concurrent edits of the same person and day that together go over the cap are both saved', async () => {
      const first = await absence(P_ANA, 600);
      const second = await absence(P_ANA, 600);

      // Both edits read the day (600 + 800 = 1400 each) before either writes.
      const barrier = barrierOnSum(UnworkedTime, 2);
      let replies;
      try {
        replies = await Promise.all([
          dispatch(`unworked-times.${first}.edit`, { actor: ana, minutes: 800 }),
          dispatch(`unworked-times.${second}.edit`, { actor: ana, minutes: 800 }),
        ]);
      } finally {
        barrier.restore();
      }

      replies.map((reply) => reply.status).should.deepEqual(['success', 'success']);
      (await UnworkedTime.sum('minutes', { where: { personId: P_ANA } })).should.equal(1600);
    });
  });

  // ==========================================================================================
  // LOG_COMMANDS
  // ==========================================================================================

  it('#789 · the note never reaches the log, not even under LOG_COMMANDS', async () => {
    const original = process.env.LOG_COMMANDS;
    process.env.LOG_COMMANDS = 'true';
    const info = sinon.spy(logger, 'info');
    try {
      const created = await dispatch<{ id: number }>('unworked-times.new', {
        actor: ana, date: dayOffset(0), minutes: 60, reason: 'medico', personId: P_ANA, note: 'Diagnóstico secreto',
      });
      await dispatch(`unworked-times.${created.data!.id}.edit`, { actor: ana, note: 'Otro diagnóstico' });
      await dispatch('worked-times.new', { actor: ana, date: dayOffset(0), minutes: 60, projectId, note: 'Nota de horas' });

      const logged = info.getCalls().map((call) => String(call.args[0])).join('\n');
      logged.should.containEql('[cmd] unworked-times.new');
      logged.should.containEql('[redacted]');
      logged.should.not.containEql('Diagnóstico secreto');
      logged.should.not.containEql('Otro diagnóstico');
      logged.should.not.containEql('Nota de horas');
      // The note is stored all the same: what is redacted is the log.
      (await UnworkedTime.findByPk(created.data!.id))!.note!.should.equal('Otro diagnóstico');
    } finally {
      info.restore();
      if (original === undefined) {
        delete process.env.LOG_COMMANDS;
      } else {
        process.env.LOG_COMMANDS = original;
      }
    }
  });
});
