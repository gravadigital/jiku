import 'mocha';
import 'should';
import request from 'supertest';
import { Application } from 'express';
import { Objective, ObjectiveActivity, Person, PersonObjective, Project, Requirement, RequirementActivity, User } from '@jiku/models';
import { start } from '../mocks/app';

/**
 * #357 · Over HTTP, through the in-process core of the fake bus: resolving or cancelling a requirement
 * with open tasks (REQ-39, REQ-E20, POR-18) and tasks in a closed requirement (TAR-31, TAR-E16).
 */
describe('#357 open tasks of a closed requirement (HTTP)', () => {
  let application: Application;
  const PROJECT = 3570;
  const PERSON = 3570;

  before(async () => {
    application = start();
    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' });
    await Project.create({
      id: PROJECT, name: 'Proyecto 357', code: 'P357', type: 'comercial', status: 'activo',
      initDate: new Date(), createdBy: 'zitadel-sub-01',
    });
    await Person.create({ id: PERSON, firstName: 'Ana', lastName: 'T', enabled: true, initDate: new Date('2026-01-01') });
  });

  after(async () => {
    await Person.destroy({ where: { id: PERSON } });
    await Project.destroy({ where: { id: PROJECT } });
    await User.destroy({ where: {} });
  });

  afterEach(async () => {
    await ObjectiveActivity.destroy({ where: {} });
    await PersonObjective.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await RequirementActivity.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
  });

  async function requirement(state = 'desarrollo', visibilityLevel = 'public'): Promise<number> {
    const created = await Requirement.create({
      title: 'Req 357', description: 'x', type: 'funcionalidad', priority: 'sin_prioridad', state,
      visibilityLevel, projectId: PROJECT, createdBy: 'zitadel-sub-01',
    } as any);
    return created.id;
  }

  async function task(requirementId: number | null, state: string): Promise<number> {
    const created = await Objective.create({
      title: `Tarea ${state}`, state, area: 'desarrollo', priority: 0, projectId: PROJECT,
      visibilityLevel: 'public', requirementId, createdBy: 'zitadel-sub-01',
    } as any);
    return created.id;
  }

  describe('PATCH /api/requirements/:reqid', () => {
    it('[REQ-E20] answers 409 with the count of open tasks and changes nothing', async () => {
      const req = await requirement();
      await task(req, 'activo');
      await task(req, 'backlog');

      const response = await request(application)
        .patch(`/api/requirements/${req}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ state: 'cancelado' })
        .expect(409);

      response.body.should.eql({
        code: 'requirement_has_open_tasks',
        message: 'El requisito tiene 2 tareas abiertas: confirmá cerrarlas para continuar',
        openTasks: 2,
      });
      (await Requirement.findByPk(req))!.state.should.equal('desarrollo');
    });

    it('[REQ-39] with closeOpenTasks resolves and finishes the open tasks', async () => {
      const req = await requirement();
      const active = await task(req, 'en_revision');

      const response = await request(application)
        .patch(`/api/requirements/${req}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ state: 'resuelto', closeOpenTasks: true })
        .expect(200);

      response.body.state.should.equal('resuelto');
      (await Objective.findByPk(active))!.state!.should.equal('finalizado');
    });

    it('[REQ-39] closeOpenTasks must be a boolean', async () => {
      const req = await requirement();
      await request(application)
        .patch(`/api/requirements/${req}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ state: 'resuelto', closeOpenTasks: 'si' })
        .expect(400);
    });
  });

  describe('PATCH /api/opus/requirements/:reqid', () => {
    it('[REQ-E20] the portal answers 409 with the count', async () => {
      const req = await requirement();
      await task(req, 'activo');

      const response = await request(application)
        .patch(`/api/opus/requirements/${req}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ state: 'resuelto' })
        .expect(409);

      response.body.code.should.equal('requirement_has_open_tasks');
      response.body.openTasks.should.equal(1);
    });

    it('[POR-18] the portal cancels and cancels the open tasks with closeOpenTasks', async () => {
      const req = await requirement();
      const active = await task(req, 'activo');

      await request(application)
        .patch(`/api/opus/requirements/${req}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ state: 'cancelado', closeOpenTasks: true })
        .expect(200);

      (await Requirement.findByPk(req))!.state.should.equal('cancelado');
      (await Objective.findByPk(active))!.state!.should.equal('cancelado');
    });
  });

  describe('tasks', () => {
    const body = { title: 'Nueva', state: 'backlog', area: 'desarrollo', priority: 1, projectId: PROJECT, personIds: [PERSON] };

    it('[TAR-E16] POST /api/objectives in a resolved requirement answers 409', async () => {
      const req = await requirement('resuelto');

      const response = await request(application)
        .post('/api/objectives')
        .set('Authorization', 'Bearer token_01_user')
        .send({ ...body, requirementId: req })
        .expect(409);

      response.body.should.eql({
        code: 'requirement_closed',
        message: 'No se pueden agregar tareas a un requisito resuelto o cancelado',
      });
      (await Objective.count()).should.equal(0);
    });

    it('[TAR-E16] PATCH /api/objectives/:id to a cancelled requirement answers 409', async () => {
      const closed = await requirement('cancelado');
      const free = await task(null, 'activo');

      await request(application)
        .patch(`/api/objectives/${free}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ title: 'x', state: 'activo', area: 'desarrollo', priority: 1, personIds: [PERSON], requirementId: closed })
        .expect(409);
    });

    it('[TAR-31] PATCH /api/objectives/:id that keeps its closed requirement is accepted', async () => {
      const closed = await requirement('resuelto');
      const done = await task(closed, 'finalizado');

      await request(application)
        .patch(`/api/objectives/${done}`)
        .set('Authorization', 'Bearer token_01_user')
        .send({ title: 'Renombrada', state: 'finalizado', area: 'desarrollo', priority: 1, personIds: [PERSON], requirementId: closed })
        .expect(200);
    });
  });
});
