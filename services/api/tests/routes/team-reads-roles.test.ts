import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import { Client, Person, Project, UnworkedTime, User, UserProjectPermission } from '@jiku/models';

// Tokens of the mock:
// token_01_user                  → sub: zitadel-sub-01, role: user
// token_03_admin                 → sub: zitadel-sub-03, role: admin
// token_04_external_user         → sub: zitadel-sub-04, role: external-user
// token_08_no_roles              → sub: zitadel-sub-08, no roles

/**
 * #627 · Reading clients, projects, persons and unworked times needs the `user` or `admin` role
 * (DEC-22). Without it the api answers 403 access_denied before validating parameters or looking
 * the entity up, so it does not reveal whether it exists.
 */

const CLIENT = 6271;
const PROJECT = 6272;
const DAY = '2026-11-02';

const denied = { code: 'access_denied', message: 'Access denied' };

describe('#627 team reads need the user or admin role', () => {
  let application: Application;
  let personId: number;

  before(async function() {
    this.timeout(30000);
    application = start();

    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'u01-627', email: 'u01-627@mail.com' } as any);
    await User.create({ id: 'zitadel-sub-04', name: 'External', username: 'ext-627', email: 'ext-627@mail.com' } as any);
    await Client.create({ id: CLIENT, name: 'Cliente 627' } as any);
    await Project.create({
      id: PROJECT, code: 'P6272', name: 'Project 6272', type: 'comercial', status: 'activo',
      priority: 1, initDate: new Date(), createdBy: 'zitadel-sub-01', clientId: CLIENT,
    } as any);
    // The client user has permission on the project: even then the team reads stay closed.
    await UserProjectPermission.create({ userId: 'zitadel-sub-04', projectId: PROJECT } as any);
    personId = (await Person.create({
      firstName: 'Persona', lastName: '627', enabled: true, mustChargeWorkedTime: true, initDate: new Date('2026-01-01'),
    } as any)).id;
    await UnworkedTime.create({ personId, date: DAY, minutes: 120, reason: 'medico' } as any);
  });

  after(async () => {
    await UnworkedTime.destroy({ where: { personId } });
    await Person.destroy({ where: { id: personId } });
    await UserProjectPermission.destroy({ where: { projectId: PROJECT } });
    await Project.destroy({ where: { id: PROJECT } });
    await Client.destroy({ where: { id: CLIENT } });
    await User.destroy({ where: { id: ['zitadel-sub-01', 'zitadel-sub-04'] } });
  });

  const get = (path: string, token: string) =>
    request(application).get(path).set('Authorization', `Bearer ${token}`);

  const expectDenied = async (paths: string[]) => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      for (const path of paths) {
        const res = await get(path, token);
        res.status.should.equal(403, `${token} ${path}`);
        res.body.should.deepEqual(denied);
      }
    }
  };

  const expectAllowed = async (paths: string[]) => {
    for (const token of ['token_01_user', 'token_03_admin']) {
      for (const path of paths) {
        (await get(path, token)).status.should.equal(200, `${token} ${path}`);
      }
    }
  };

  describe('clients', () => {
    it('[CLI-E15] a client user or an identity with no role gets 403 listing clients or reading one', async () => {
      await expectDenied(['/api/clients', `/api/clients/${CLIENT}`]);
    });

    it('[CLI-E15] the 403 comes before looking the client up: an unknown client gives the same answer', async () => {
      await expectDenied(['/api/clients/987654321']);
    });

    it('[CLI-09] a user and an admin list the clients with their projects and read one', async () => {
      await expectAllowed(['/api/clients', `/api/clients/${CLIENT}`]);
      const list = await get('/api/clients', 'token_01_user');
      const client = list.body.find((c: any) => c.id === CLIENT);
      client.projects.map((p: any) => p.id).should.containEql(PROJECT);
      const one = await get(`/api/clients/${CLIENT}`, 'token_03_admin');
      one.body.id.should.equal(CLIENT);
      one.body.projects.map((p: any) => p.id).should.containEql(PROJECT);
    });
  });

  describe('projects', () => {
    it('[PRY-E14] a client user or an identity with no role gets 403 listing projects or reading one', async () => {
      await expectDenied(['/api/projects', `/api/projects/${PROJECT}`]);
    });

    it('[PRY-E14] the 403 comes before validating the parameters or looking the project up', async () => {
      await expectDenied(['/api/projects?type=nope&limit=0', '/api/projects/987654321']);
    });

    it('[PRY-05] a user and an admin list projects and read one with its creator and full client', async () => {
      await expectAllowed(['/api/projects', `/api/projects/${PROJECT}`]);
      const one = await get(`/api/projects/${PROJECT}`, 'token_01_user');
      one.body.creator.should.have.properties(['id', 'name', 'email', 'identityType']);
      one.body.client.id.should.equal(CLIENT);
      one.body.client.name.should.equal('Cliente 627');
    });
  });

  describe('persons', () => {
    it('[PER-E5] a client user or an identity with no role gets 403 reading the persons', async () => {
      await expectDenied(['/api/persons']);
    });

    it('[PER-01] a user and an admin read the enabled persons', async () => {
      await expectAllowed(['/api/persons']);
      const res = await get('/api/persons', 'token_01_user');
      res.body.map((p: any) => p.id).should.containEql(personId);
    });
  });

  describe('unworked times', () => {
    const paths = () => [
      '/api/unworked-times/reasons',
      `/api/unworked-times?date=${DAY}&personId=${personId}`,
      `/api/unworked-times/report?dateFrom=${DAY}&dateTo=${DAY}&personId=${personId}`,
    ];

    it('[AUS-E13] a client user or an identity with no role gets 403 for the reasons, a day or the report', async () => {
      await expectDenied(paths());
    });

    it('[AUS-E13] the 403 comes before validating the parameters', async () => {
      await expectDenied(['/api/unworked-times', '/api/unworked-times/report?dateFrom=x']);
    });

    it('[AUS-03] a user and an admin read the nine reasons', async () => {
      await expectAllowed(['/api/unworked-times/reasons']);
      const res = await get('/api/unworked-times/reasons', 'token_03_admin');
      res.body.map((r: any) => r.value).should.deepEqual([
        'tramite', 'corte_servicios', 'vacaciones', 'dia_no_laborable', 'personal', 'medico', 'estudio',
        'enfermedad', 'otro',
      ]);
    });

    it('[AUS-07] a user and an admin read the unworked times of any person on a day, with the reason', async () => {
      for (const token of ['token_01_user', 'token_03_admin']) {
        const res = await get(`/api/unworked-times?date=${DAY}&personId=${personId}`, token);
        res.status.should.equal(200);
        res.body.length.should.equal(1);
        res.body[0].reason.should.equal('medico');
      }
    });

    it('[AUS-08] a user and an admin read the unworked times report of any person', async () => {
      for (const token of ['token_01_user', 'token_03_admin']) {
        const res = await get(`/api/unworked-times/report?dateFrom=${DAY}&dateTo=${DAY}&personId=${personId}`, token);
        res.status.should.equal(200);
        res.body.should.deepEqual([
          { date: DAY, totalMinutes: 120, entries: [{ id: res.body[0].entries[0].id, minutes: 120, reason: 'medico' }] },
        ]);
      }
    });
  });
});
