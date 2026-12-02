import 'mocha';
import should from 'should';
import { Objective, ObjectiveActivity, PersonObjective, Project, Requirement, RequirementActivity, User } from '@jiku/models';
import { DomainEvent, ErrorCode } from '@jiku/nats-protocol';
import { sequelize } from '../../src/models';
import { dispatch, fakePublisher } from '../helpers/dispatch';

/**
 * #357 · Open tasks of a requirement that is resolved or cancelled (REQ-39, REQ-E20), and tasks in
 * a resolved or cancelled requirement (TAR-31, TAR-E16), through the real dispatcher.
 */
const CREATOR = 'zitadel-sub-open-tasks';
/** A connector: `internal-app`, publishing directly, without the envelope (as jiku-github-sync). */
const CONNECTOR = 'connector-open-tasks';

describe('#357 open tasks of a closed requirement', () => {
  let projectId: number;

  before(async () => {
    await User.create({ id: CREATOR, name: 'Creador', username: 'creador-ot', email: 'ot@mail.com' });
    await User.create({
      id: CONNECTOR, name: 'Conector', username: 'conector-ot', email: 'conector-ot@mail.com',
      roles: ['internal-app'],
    } as any);
    const project = await Project.create({
      name: 'Proyecto OT', code: 'OTSK', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: CREATOR,
    });
    projectId = project.id;
  });

  after(async () => {
    await Project.destroy({ where: { id: projectId } });
    await User.destroy({ where: { id: [CREATOR, CONNECTOR] } });
  });

  beforeEach(() => fakePublisher.reset());

  afterEach(async () => {
    await ObjectiveActivity.destroy({ where: {} });
    await PersonObjective.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await RequirementActivity.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
  });

  async function requirement(state = 'desarrollo', type = 'funcionalidad'): Promise<number> {
    const created = await Requirement.create({
      title: 'Req', description: 'x', projectId, state, type, createdBy: CREATOR,
    } as any);
    return created.id;
  }

  async function task(requirementId: number | null, state: string): Promise<number> {
    const created = await Objective.create({
      title: `Tarea ${state}`, state, area: 'desarrollo', priority: 0, projectId,
      visibilityLevel: 'public', requirementId, createdBy: CREATOR,
    } as any);
    return created.id;
  }

  async function stateOf(id: number): Promise<string> {
    return (await Objective.findByPk(id))!.state as string;
  }

  function published(type: string): DomainEvent[] {
    return fakePublisher.published
      .map((p) => p.payload as DomainEvent)
      .filter((event) => event.type === type);
  }

  describe('requirements.{id}.edit', () => {
    it('[REQ-E20] refuses to resolve with open tasks without the confirmation, and changes nothing', async () => {
      const req = await requirement();
      await task(req, 'backlog');
      await task(req, 'activo');
      await task(req, 'en_revision');
      await task(req, 'finalizado');

      const reply = await dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'resuelto' });

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);
      reply.errorMessage!.should.equal('El requisito tiene 3 tareas abiertas: confirmá cerrarlas para continuar');
      reply.errorDetails!.should.eql({ openTasks: 3 });
      (await Requirement.findByPk(req))!.state.should.equal('desarrollo');
      (await Objective.count({ where: { requirementId: req, state: 'finalizado' } })).should.equal(1);
      (await ObjectiveActivity.count()).should.equal(0);
      fakePublisher.published.length.should.equal(0);
    });

    it('[REQ-E20] refuses to cancel with one open task, with the text REQ-E20 fixes', async () => {
      const req = await requirement();
      await task(req, 'activo');

      const reply = await dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'cancelado' });

      reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);
      reply.errorMessage!.should.equal('El requisito tiene 1 tareas abiertas: confirmá cerrarlas para continuar');
      reply.errorDetails!.should.eql({ openTasks: 1 });
      (await Requirement.findByPk(req))!.state.should.equal('desarrollo');
    });

    it('[REQ-39] resolving with the confirmation finishes the open tasks with activity and events', async () => {
      const req = await requirement();
      const backlog = await task(req, 'backlog');
      const active = await task(req, 'activo');
      const review = await task(req, 'en_revision');
      const cancelled = await task(req, 'cancelado');
      const other = await task(null, 'activo');

      const reply = await dispatch(`requirements.${req}.edit`, {
        editor: CREATOR, state: 'resuelto', closeOpenTasks: true,
      });

      reply.status.should.equal('success');
      (await Requirement.findByPk(req))!.state.should.equal('resuelto');
      for (const id of [backlog, active, review]) {
        (await stateOf(id)).should.equal('finalizado');
        (await Objective.findByPk(id))!.finishedAt!.should.be.instanceOf(Date);
      }
      (await stateOf(cancelled)).should.equal('cancelado');
      (await stateOf(other)).should.equal('activo');

      const activity = await ObjectiveActivity.findAll({ order: [['objectiveId', 'ASC']] });
      activity.map((a) => [a.objectiveId, a.typeOfActivity, a.previousValue, a.newValue, a.visibilityLevel, a.changedBy])
        .should.eql([
          [backlog, 'state', 'backlog', 'finalizado', 'public', CREATOR],
          [active, 'state', 'activo', 'finalizado', 'public', CREATOR],
          [review, 'state', 'en_revision', 'finalizado', 'public', CREATOR],
        ]);

      const taskEvents = published('task.state.changed');
      taskEvents.map((e) => e.entity.id).sort().should.eql([backlog, active, review].sort());
      taskEvents.forEach((e) => (e.changes as any).state.to.should.equal('finalizado'));
      published('requirement.resolved').length.should.equal(1);
    });

    it('[REQ-39] cancelling with the confirmation cancels the open tasks', async () => {
      const req = await requirement();
      const active = await task(req, 'activo');
      const done = await task(req, 'finalizado');

      const reply = await dispatch(`requirements.${req}.edit`, {
        editor: CREATOR, state: 'cancelado', closeOpenTasks: true,
      });

      reply.status.should.equal('success');
      (await stateOf(active)).should.equal('cancelado');
      (await stateOf(done)).should.equal('finalizado');
      should((await Objective.findByPk(active))!.finishedAt).be.null();
      published('task.state.changed').length.should.equal(1);
    });

    it('[REQ-39] without open tasks the confirmation is not needed', async () => {
      const req = await requirement();
      await task(req, 'finalizado');

      const reply = await dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'resuelto' });

      reply.status.should.equal('success');
      (await Requirement.findByPk(req))!.state.should.equal('resuelto');
    });

    it('[REQ-39] a change that does not resolve or cancel ignores the open tasks', async () => {
      const req = await requirement();
      await task(req, 'activo');

      (await dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'revision' })).status
        .should.equal('success');
      (await dispatch(`requirements.${req}.edit`, { editor: CREATOR, title: 'Otro título' })).status
        .should.equal('success');
    });

    it('[REQ-39] a resolved requirement with open tasks (before #357) is cancelled only with the confirmation', async () => {
      const req = await requirement('resuelto');
      const legacy = await task(req, 'activo');

      (await dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'cancelado' })).errorCode!
        .should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);
      (await dispatch(`requirements.${req}.edit`, { editor: CREATOR, title: 'Sigue resuelto' })).status
        .should.equal('success');
      (await stateOf(legacy)).should.equal('activo');
    });

    it('[REQ-E20] a connector on the bus is refused too, and closes them with the confirmation', async () => {
      const req = await requirement();
      const active = await task(req, 'activo');

      const refused = await dispatch(`requirements.${req}.edit`, { state: 'resuelto' }, CONNECTOR);
      refused.errorCode!.should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);

      const done = await dispatch(`requirements.${req}.edit`, { state: 'resuelto', closeOpenTasks: true }, CONNECTOR);
      done.status.should.equal('success');
      (await stateOf(active)).should.equal('finalizado');
      (await ObjectiveActivity.findOne({ where: { objectiveId: active } }))!.changedBy.should.equal(CONNECTOR);
    });

    it('[REQ-39] the tasks are closed only if the whole edit commits', async () => {
      const req = await requirement();
      const active = await task(req, 'activo');

      const reply = await dispatch(`requirements.${req}.edit`, {
        editor: CREATOR, state: 'resuelto', closeOpenTasks: true, fileIds: [999999999],
      });

      reply.status.should.equal('failure');
      (await stateOf(active)).should.equal('activo');
      (await Requirement.findByPk(req))!.state.should.equal('desarrollo');
    });
  });

  describe('requirements.{id}.resolve', () => {
    it('[REQ-E20] refuses with open tasks without the confirmation', async () => {
      const req = await requirement();
      await task(req, 'backlog');

      const reply = await dispatch(`requirements.${req}.resolve`, { editor: CREATOR, type: 'otro' });

      reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);
      reply.errorDetails!.should.eql({ openTasks: 1 });
      (await Requirement.findByPk(req))!.state.should.equal('desarrollo');
    });

    it('[REQ-39] resolves and finishes the open tasks with the confirmation', async () => {
      const req = await requirement();
      const backlog = await task(req, 'backlog');

      const reply = await dispatch(`requirements.${req}.resolve`, {
        editor: CREATOR, type: 'otro', closeOpenTasks: true,
      });

      reply.status.should.equal('success');
      (await stateOf(backlog)).should.equal('finalizado');
      published('task.state.changed').length.should.equal(1);
    });
  });

  describe('tasks', () => {
    const base = { creator: CREATOR, title: 'Nueva', responsiblePersonIds: [] as number[] };

    for (const closed of ['resuelto', 'cancelado']) {
      it(`[TAR-E16] tasks.new in a ${closed} requirement is refused and creates nothing`, async () => {
        const req = await requirement(closed);

        const reply = await dispatch('tasks.new', { ...base, projectId, requirementId: req });

        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_CLOSED);
        reply.errorMessage!.should.equal('No se pueden agregar tareas a un requisito resuelto o cancelado');
        (await Objective.count()).should.equal(0);
      });
    }

    it('[TAR-31] tasks.new in an open requirement still works, also as a finished task', async () => {
      const req = await requirement('revision');
      (await dispatch('tasks.new', { ...base, projectId, requirementId: req })).status.should.equal('success');
      (await dispatch('tasks.new', { ...base, projectId, requirementId: req, state: 'finalizado' })).status
        .should.equal('success');
    });

    it('[TAR-E16] a connector cannot create a task in a closed requirement either', async () => {
      const req = await requirement('resuelto');
      const reply = await dispatch('tasks.new', { title: 'x', responsiblePersonIds: [], projectId, requirementId: req }, CONNECTOR);
      reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_CLOSED);
    });

    it('[TAR-E16] moving a task to a resolved or cancelled requirement is refused', async () => {
      const open = await requirement();
      const closed = await requirement('cancelado');
      const free = await task(null, 'activo');
      const linked = await task(open, 'finalizado');

      for (const id of [free, linked]) {
        const reply = await dispatch(`tasks.${id}.edit`, { editor: CREATOR, requirementId: closed });
        reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_CLOSED);
      }
      should((await Objective.findByPk(free))!.requirementId).be.null();
      (await Objective.findByPk(linked))!.requirementId!.should.equal(open);
    });

    it('[TAR-31] editing a task of a closed requirement that keeps its requirement is allowed', async () => {
      const closed = await requirement('resuelto');
      const done = await task(closed, 'finalizado');

      const reply = await dispatch(`tasks.${done}.edit`, {
        editor: CREATOR, title: 'Renombrada', requirementId: closed,
      });

      reply.status.should.equal('success');
      (await Objective.findByPk(done))!.title.should.equal('Renombrada');
    });

    it('[TAR-31] a task cannot slip into a requirement that is being resolved at the same time', async () => {
      const req = await requirement();
      // The resolution holds the requirement row; the task creation runs while it is open.
      const t = await sequelize.transaction();
      try {
        await Requirement.findByPk(req, { transaction: t, lock: t.LOCK.UPDATE });
        const creating = dispatch('tasks.new', { ...base, projectId, requirementId: req });
        await new Promise((resolve) => setTimeout(resolve, 300));
        await Requirement.update({ state: 'resuelto' }, { where: { id: req }, transaction: t, hooks: false });
        await t.commit();
        const reply = await creating;
        reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_CLOSED);
      } catch (error) {
        await t.rollback().catch(() => undefined);
        throw error;
      }
      (await Objective.count({ where: { requirementId: req } })).should.equal(0);
    });

    it('[TAR-12][REQ-39] a task edit that crosses a confirmed resolution waits for it and records the real previous state', async () => {
      const req = await requirement();
      const id = await task(req, 'activo');
      // The resolution holds the requirement FOR UPDATE and has already finished the open task; the
      // edit (no requirementId in the payload) starts before it commits.
      const t = await sequelize.transaction();
      let editing: ReturnType<typeof dispatch> | undefined;
      try {
        await Requirement.findByPk(req, { transaction: t, lock: t.LOCK.UPDATE });
        await Objective.update({ state: 'finalizado' }, { where: { id }, transaction: t, hooks: false });
        editing = dispatch(`tasks.${id}.edit`, { editor: CREATOR, state: 'en_revision' });
        await new Promise((resolve) => setTimeout(resolve, 300));
        await Requirement.update({ state: 'resuelto' }, { where: { id: req }, transaction: t, hooks: false });
        await t.commit();
      } catch (error) {
        await t.rollback().catch(() => undefined);
        throw error;
      }
      const reply = await editing!;

      // Reopening a task of a closed requirement stays allowed (TAR-31): the edit runs after the
      // resolution, as if it had been sent later, never on the state it read before it.
      reply.status.should.equal('success');
      (await stateOf(id)).should.equal('en_revision');
      const activity = await ObjectiveActivity.findAll({ where: { objectiveId: id, typeOfActivity: 'state' } });
      activity.map((a) => [a.previousValue, a.newValue]).should.eql([['finalizado', 'en_revision']]);
      const changed = published('task.state.changed') as any[];
      changed.map((e) => [e.changes.state.from, e.changes.state.to]).should.eql([['finalizado', 'en_revision']]);
    });

    it('[TAR-12][REQ-39] a task edit never locks a requirement after the task, so it cannot deadlock with a resolution', async () => {
      const from = await requirement();
      const to = await requirement();
      const id = await task(from, 'activo');
      // A move from `from` to `to` holds the task (and `to`, through its foreign key). The edit read
      // the task in `from` before the move and waits for the task; a resolution of `to` waits for
      // the requirement. When the move commits, both go on at once.
      const move = await sequelize.transaction();
      const resolution = await sequelize.transaction();
      try {
        await Objective.findByPk(id, { transaction: move, lock: move.LOCK.UPDATE });
        await Objective.update({ requirementId: to }, { where: { id }, transaction: move, hooks: false });
        const editing = dispatch(`tasks.${id}.edit`, { editor: CREATOR, state: 'en_revision' });
        await new Promise((resolve) => setTimeout(resolve, 300));
        const lockingRequirement = Requirement.findByPk(to, { transaction: resolution, lock: resolution.LOCK.UPDATE });
        await new Promise((resolve) => setTimeout(resolve, 300));
        await move.commit();
        await lockingRequirement;
        await new Promise((resolve) => setTimeout(resolve, 300));
        // The resolution now locks the open tasks of `to`, the moved one among them. Had the edit
        // asked for `to` after locking the task, the two would wait for each other.
        const lockingTasks = Objective.findAll({
          where: { requirementId: to }, transaction: resolution, lock: resolution.LOCK.UPDATE,
        });
        const [reply, locked] = await Promise.all([editing, lockingTasks]);
        reply.status.should.equal('success');
        locked.map((t) => t.state).should.eql(['en_revision']);
        await resolution.commit();
      } catch (error) {
        await move.rollback().catch(() => undefined);
        await resolution.rollback().catch(() => undefined);
        throw error;
      }
      (await stateOf(id)).should.equal('en_revision');
    });

    it('[REQ-39] a task created first is counted by a resolution that starts while it is open', async () => {
      const req = await requirement();
      // A task insert holding the requirement FOR SHARE: the resolution has to wait for it.
      const t = await sequelize.transaction();
      try {
        await Requirement.findByPk(req, { transaction: t, lock: t.LOCK.SHARE });
        await Objective.create({
          title: 'Concurrente', state: 'activo', area: 'desarrollo', priority: 0, projectId,
          visibilityLevel: 'public', requirementId: req, createdBy: CREATOR,
        } as any, { transaction: t });
        const resolving = dispatch(`requirements.${req}.edit`, { editor: CREATOR, state: 'resuelto' });
        await new Promise((resolve) => setTimeout(resolve, 300));
        await t.commit();
        const reply = await resolving;
        reply.errorCode!.should.equal(ErrorCode.REQUIREMENT_HAS_OPEN_TASKS);
      } catch (error) {
        await t.rollback().catch(() => undefined);
        throw error;
      }
    });
  });
});
