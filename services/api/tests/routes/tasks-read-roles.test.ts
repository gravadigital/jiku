import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import { Objective, Project, User, UserProjectPermission } from '@jiku/models';

// Tokens of the mock:
// token_01_user                  → sub: zitadel-sub-01, role: user
// token_03_admin                 → sub: zitadel-sub-03, role: admin
// token_04_external_user         → sub: zitadel-sub-04, role: external-user
// token_08_no_roles              → sub: zitadel-sub-08, no roles

/**
 * #628 · Reading tasks needs the `user` or `admin` role (TAR-28, DEC-18): listing them, their
 * detail and «Tareas por proyecto». A client user, even with permission on the project of a
 * public task, gets the 403 of TAR-E15 and nothing of the task.
 */

const PROJECT = 6283;

describe('#628 task reads need the user or admin role', () => {
  let application: Application;
  let taskId: number;

  before(async function() {
    this.timeout(30000);
    application = start();

    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'u01-628t', email: 'u01-628t@mail.com' } as any);
    await User.create({ id: 'zitadel-sub-04', name: 'External', username: 'ext-628t', email: 'ext-628t@mail.com' } as any);
    await Project.create({
      id: PROJECT, code: 'P6283', name: 'Project 6283', type: 'comercial', status: 'activo',
      priority: 1, initDate: new Date(), createdBy: 'zitadel-sub-01',
    } as any);
    taskId = (await Objective.create({
      title: 'Tarea pública', state: 'activo', area: 'desarrollo', priority: 1,
      projectId: PROJECT, createdBy: 'zitadel-sub-01', visibilityLevel: 'public',
    } as any)).id;
    await UserProjectPermission.create({ userId: 'zitadel-sub-04', projectId: PROJECT } as any);
  });

  after(async () => {
    await UserProjectPermission.destroy({ where: {} });
    await Objective.destroy({ where: { projectId: PROJECT } });
    await Project.destroy({ where: { id: PROJECT } });
    await User.destroy({ where: { id: ['zitadel-sub-01', 'zitadel-sub-04'] } });
  });

  const routes = () => [
    `/api/objectives?projectId=${PROJECT}`,
    `/api/objectives/${taskId}`,
    '/api/projects/objectives-summary',
  ];

  const get = (path: string, token: string) =>
    request(application).get(path).set('Authorization', `Bearer ${token}`);

  it('[TAR-E15] a client user gets 403 access_denied listing tasks, reading one or reading «Tareas por proyecto»', async () => {
    for (const path of routes()) {
      const res = await get(path, 'token_04_external_user');
      res.status.should.equal(403, path);
      res.body.should.deepEqual({ code: 'access_denied', message: 'Access denied' });
    }
  });

  it('[TAR-E15] a user with no role gets the same 403', async () => {
    for (const path of routes()) {
      const res = await get(path, 'token_08_no_roles');
      res.status.should.equal(403, path);
      res.body.should.deepEqual({ code: 'access_denied', message: 'Access denied' });
    }
  });

  it('[TAR-28] a user and an admin read tasks, a task and «Tareas por proyecto»', async () => {
    for (const token of ['token_01_user', 'token_03_admin']) {
      for (const path of routes()) {
        (await get(path, token)).status.should.equal(200, `${token} ${path}`);
      }
    }
  });
});
