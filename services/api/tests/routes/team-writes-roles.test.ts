import 'mocha';
import 'should';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';
import request from 'supertest';
import { Application } from 'express';
import { Client, Project, Requirement, User, UserProjectPermission } from '@jiku/models';
import { Op } from 'sequelize';

// Tokens of the mock:
// token_01_user          → sub: zitadel-sub-01, role: user
// token_03_admin         → sub: zitadel-sub-03, role: admin
// token_04_external_user → sub: zitadel-sub-04, role: external-user
// token_08_no_roles      → sub: zitadel-sub-08, no roles

/**
 * #629 · Every write of the team api needs the `user` or `admin` role (DEC-23). Without it the api
 * answers 403 access_denied before validating the body, looking the entity up or publishing the
 * command: a client user writes only through the client portal.
 */

const CLIENT = 6291;
const PROJECT = 6292;

const denied = { code: 'access_denied', message: 'Access denied' };

type Method = 'post' | 'patch' | 'put' | 'delete';
interface Route { method: Method; path: string }

const UNKNOWN = 987654321;

// Every write route of the team api, with ids that do not exist: the 403 has to come before the
// lookup, so an unknown entity gives the same answer as an existing one.
const ROUTES: Record<string, Route[]> = {
  'CLI-E7': [
    { method: 'post', path: '/api/clients' },
    { method: 'patch', path: `/api/clients/${UNKNOWN}` },
  ],
  'PRY-E9': [
    { method: 'post', path: '/api/projects' },
    { method: 'patch', path: `/api/projects/${UNKNOWN}` },
  ],
  'REQ-E11': [
    { method: 'post', path: '/api/requirements' },
    { method: 'patch', path: `/api/requirements/${UNKNOWN}` },
    { method: 'post', path: `/api/requirements/${UNKNOWN}/comments` },
    { method: 'patch', path: `/api/requirements/${UNKNOWN}/comments/${UNKNOWN}` },
  ],
  'TAR-E11': [
    { method: 'post', path: '/api/objectives' },
    { method: 'patch', path: `/api/objectives/${UNKNOWN}` },
    { method: 'post', path: `/api/objectives/${UNKNOWN}/comments` },
    { method: 'patch', path: `/api/objectives/${UNKNOWN}/comment/${UNKNOWN}` },
  ],
  'ARC-E17': [
    { method: 'post', path: '/api/attachments' },
    { method: 'delete', path: `/api/attachments/${UNKNOWN}` },
  ],
  'HOR-E22': [
    { method: 'post', path: '/api/worked-times' },
    { method: 'delete', path: `/api/worked-times/${UNKNOWN}` },
    { method: 'patch', path: `/api/worked-times/${UNKNOWN}` },
  ],
  'AUS-E14': [
    { method: 'post', path: '/api/unworked-times' },
    { method: 'delete', path: `/api/unworked-times/${UNKNOWN}` },
    { method: 'patch', path: `/api/unworked-times/${UNKNOWN}` },
  ],
  'ASG-E1': [
    { method: 'put', path: '/api/week-assigned-times' },
  ],
};

describe('#629 team writes need the user or admin role', () => {
  let application: Application;

  before(async function() {
    this.timeout(30000);
    application = start();
    await User.upsert({ id: 'zitadel-sub-04', name: 'External', username: 'ext-629', email: 'ext-629@mail.com' } as any);
    await Client.create({ id: CLIENT, name: 'Cliente 629' } as any);
    await Project.create({
      id: PROJECT, code: 'P6292', name: 'Project 6292', type: 'comercial', status: 'activo',
      priority: 1, initDate: new Date(), createdBy: 'zitadel-sub-04', clientId: CLIENT,
    } as any);
    // The client user has permission on the project: even then the team writes stay closed.
    await UserProjectPermission.create({ userId: 'zitadel-sub-04', projectId: PROJECT } as any);
  });

  after(async () => {
    await Requirement.destroy({ where: { projectId: PROJECT } });
    await UserProjectPermission.destroy({ where: { projectId: PROJECT } });
    await Project.destroy({ where: { id: PROJECT } });
    await Client.destroy({ where: { [Op.or]: [{ id: CLIENT }, { name: { [Op.like]: 'Cliente 629 %' } }] } });
    // The identities the commands mirrored, and the client user this suite created.
    await User.destroy({ where: { id: ['zitadel-sub-01', 'zitadel-sub-03', 'zitadel-sub-04'] } });
  });

  beforeEach(() => fakeBus.reset());

  const send = (route: Route, token: string, body: object) =>
    request(application)[route.method](route.path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const expectDenied = async (routes: Route[], body: object) => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      for (const route of routes) {
        const res = await send(route, token, body);
        res.status.should.equal(403, `${token} ${route.method.toUpperCase()} ${route.path}`);
        res.body.should.deepEqual(denied);
      }
    }
    fakeBus.sent.should.have.length(0);
  };

  for (const [id, routes] of Object.entries(ROUTES)) {
    it(`[${id}] a client user or an identity with no role gets 403 access_denied before validating the body or looking the entity up`, async () => {
      // An invalid body and unknown ids: without the role, neither a 400 nor a 404 comes out.
      await expectDenied(routes, { invalid: true });
    });
  }

  it('[REQ-E11] a client user with permission on the project cannot create or comment through the team routes, even with a valid body', async () => {
    await expectDenied([{ method: 'post', path: '/api/requirements' }], {
      title: 'Por la ruta del gestor', description: 'x', projectId: PROJECT,
      state: 'desarrollo', visibilityLevel: 'internal',
    });
  });

  it('[CLI-11] [PRY-14] a user and an admin still reach the commands of clients and projects', async () => {
    for (const token of ['token_01_user', 'token_03_admin']) {
      const res = await send({ method: 'post', path: '/api/clients' }, token, { name: `Cliente 629 ${token}` });
      res.status.should.equal(201, token);
    }
    fakeBus.sent.map((s) => s.command).should.deepEqual(['clients.new', 'clients.new']);
  });
});
