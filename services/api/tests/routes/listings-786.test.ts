import 'mocha';
import should from 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import {
  Client,
  Objective,
  Person,
  PersonObjective,
  PersonRequirement,
  Project,
  ProjectPerson,
  Requirement,
  User,
} from '@jiku/models';
import { addDays, dayIn, teamTimeZone } from '../../lib/utils/team-time-zone';

/**
 * The manager's listings (#786): the new filters, orders and searches of the projects,
 * requirements and tasks lists, and their counts per option (PRY-18, REQ-42, TAR-34).
 */
describe('Listings of the manager (#786)', () => {
  let application: Application;
  const USER = 'Bearer token_01_user';
  const today = dayIn(new Date(), teamTimeZone());

  const ids = (response: any) => response.body.map((row: any) => row.id);

  before(async () => {
    application = start();
    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' });
    await Client.bulkCreate([
      { id: 1, name: 'EXO' },
      { id: 2, name: 'ACME' },
    ]);
    await Person.bulkCreate([
      { id: 1, firstName: 'Ana', lastName: 'Admin', enabled: true, initDate: new Date(), userId: 'zitadel-sub-01' },
      { id: 2, firstName: 'Luis', lastName: 'Lopez', enabled: true, initDate: new Date() },
    ]);
    const project = (id: number, fields: any) => ({
      id,
      code: `C${id}`,
      priority: 1,
      originId: 1,
      createdBy: 'zitadel-sub-01',
      initDate: new Date(`2026-0${id}-01`),
      ...fields,
    });
    await Project.bulkCreate([
      project(1, { name: 'Zeta', description: 'Portal de pagos', type: 'comercial', status: 'activo', clientId: 1, endDate: '2026-12-31' }),
      project(2, { name: 'Alfa', description: 'Interno de RRHH', type: 'interno', status: 'activo', clientId: 2, endDate: '2026-10-01' }),
      project(3, { name: 'Beta', description: 'Analisis de pagos', type: 'interno', status: 'analisis', clientId: 1 }),
      project(4, { name: 'Gamma', description: 'Viejo', type: 'investigacion', status: 'finalizado' }),
    ]);
    await ProjectPerson.bulkCreate([
      { projectId: 1, personId: 1 },
      { projectId: 3, personId: 1 },
      { projectId: 2, personId: 2 },
    ]);
    const requirement = (id: number, fields: any) => ({
      id,
      description: 'd',
      projectId: 1,
      createdBy: 'zitadel-sub-01',
      createdAt: new Date(Date.UTC(2026, 0, id)),
      ...fields,
    });
    await Requirement.bulkCreate([
      requirement(101, { title: 'Login con Google', type: 'funcionalidad', priority: 'urgente', state: 'desarrollo', projectId: 2 }),
      requirement(102, { title: 'Exportar 101 filas', type: null, priority: 'alta', state: 'analisis' }),
      requirement(103, { title: 'Arreglar login', type: 'incidencia', priority: 'baja', state: 'revision', projectId: 3 }),
      requirement(104, { title: 'Otra cosa', type: 'mejora', priority: 'sin_prioridad', state: 'resuelto' }),
      requirement(105, { title: 'Prioridad media', type: null, priority: 'media', state: 'desarrollo' }),
    ]);
    await PersonRequirement.bulkCreate([
      { requirementId: 101, personId: 1, isLeader: true },
      { requirementId: 101, personId: 2, isLeader: false },
      { requirementId: 103, personId: 2, isLeader: true },
    ]);
    const task = (id: number, fields: any) => ({
      id,
      description: 'd',
      area: 'desarrollo',
      priority: 1,
      projectId: 1,
      createdBy: 'zitadel-sub-01',
      createdAt: new Date(Date.UTC(2026, 0, id - 200)),
      ...fields,
    });
    await Objective.bulkCreate([
      task(201, { title: 'Tarea vencida', state: 'activo', estimatedFinishDate: addDays(today, -1) }),
      task(202, { title: 'Tarea de hoy', state: 'activo', area: 'diseño', estimatedFinishDate: today, projectId: 2 }),
      task(203, { title: 'Tarea en seis dias', state: 'en_revision', area: 'gestion', estimatedFinishDate: addDays(today, 6) }),
      task(204, { title: 'Tarea lejana', state: 'backlog', area: 'investigacion', estimatedFinishDate: addDays(today, 7), projectId: 3 }),
      task(205, { title: 'Tarea sin fecha 201', state: 'finalizado', estimatedFinishDate: null }),
    ]);
    await PersonObjective.bulkCreate([
      { objectiveId: 201, personId: 1, isLeader: true, active: true },
      { objectiveId: 201, personId: 2, isLeader: false, active: true },
      { objectiveId: 203, personId: 2, isLeader: true, active: true },
    ]);
  });

  after(async () => {
    await PersonObjective.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await PersonRequirement.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await ProjectPerson.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await Person.destroy({ where: {} });
    await Client.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  describe('GET /api/projects', () => {
    it('[PRY-03] searches the text in the name or the description, ignoring case', async () => {
      const response = await request(application).get('/api/projects?search=PAGOS&sort=id').set('Authorization', USER).expect(200);
      ids(response).should.eql([1, 3]);
    });

    it('[PRY-03] filters by client and by several types and states separated by comma', async () => {
      const byClient = await request(application).get('/api/projects?clientId=1&sort=id').set('Authorization', USER).expect(200);
      ids(byClient).should.eql([1, 3]);
      const byTypes = await request(application)
        .get('/api/projects?type=interno,investigacion&state=analisis,finalizado&sort=id')
        .set('Authorization', USER)
        .expect(200);
      ids(byTypes).should.eql([3, 4]);
    });

    it('[PRY-03] count=true answers only how many projects meet the filters', async () => {
      const response = await request(application).get('/api/projects?state=activo&count=true').set('Authorization', USER).expect(200);
      response.body.should.equal(2);
    });

    it('[PRY-01] sorts by name (A–Z) and by the estimated close, the closest first and without a date last', async () => {
      const byName = await request(application).get('/api/projects?sort=name').set('Authorization', USER).expect(200);
      ids(byName).should.eql([2, 3, 4, 1]);
      const byClose = await request(application).get('/api/projects?sort=endDate').set('Authorization', USER).expect(200);
      ids(byClose).slice(0, 2).should.eql([2, 1]);
    });

    it('[PRY-01] projects of the same day come most recent first, so the pages neither repeat nor skip one (#798)', async () => {
      // The start date and the estimated close are calendar days (PRY-20): several projects share one.
      const code = 'MISMO-DIA';
      await Project.bulkCreate([51, 53, 52, 54].map((id) => ({
        id, code, name: `Mismo dia ${id}`, description: 'x', type: 'comercial', status: 'cancelado', priority: 1,
        createdBy: 'zitadel-sub-01', initDate: '2026-03-02', endDate: '2026-05-31', createdAt: new Date('2026-03-02T12:00:00Z'),
      })) as any);
      try {
        for (const sort of ['-initDate', 'initDate', 'endDate']) {
          const seen: number[] = [];
          for (const page of [1, 2, 3, 4]) {
            const response = await request(application)
              .get(`/api/projects?state=cancelado&sort=${sort}&limit=1&page=${page}`).set('Authorization', USER).expect(200);
            seen.push(...ids(response));
          }
          seen.should.eql([54, 53, 52, 51], sort);
        }
      } finally {
        await Project.destroy({ where: { code } });
      }
    });

    it('[PRY-04] a limit from 1 to 50 is kept', async () => {
      const response = await request(application).get('/api/projects?limit=50').set('Authorization', USER).expect(200);
      response.body.length.should.equal(4);
      const two = await request(application).get('/api/projects?limit=2&page=2&sort=id').set('Authorization', USER).expect(200);
      ids(two).should.eql([3, 4]);
    });

    for (const query of ['limit=51', 'type=interno,otro', 'state=activo,viejo', 'clientId=abc']) {
      it(`[PRY-E7] ${query} answers 400 invalid_fields, in the list and in the counts`, async () => {
        for (const path of ['/api/projects', '/api/projects/counts']) {
          if (path.endsWith('counts') && query.startsWith('limit')) continue;
          const response = await request(application).get(`${path}?${query}`).set('Authorization', USER).expect(400);
          response.body.code.should.equal('invalid_fields');
          response.body.message.should.startWith('Invalid field - ');
        }
      });
    }

    it('[PRY-03] the search ignores the spaces around the text', async () => {
      const response = await request(application).get('/api/projects?search=%20%20PAGOS%20&sort=id').set('Authorization', USER).expect(200);
      ids(response).should.eql([1, 3]);
    });

    it('[PRY-19] mine=true gives only the projects the caller\'s Persona takes part in', async () => {
      const mine = await request(application).get('/api/projects?mine=true&sort=id').set('Authorization', USER).expect(200);
      ids(mine).should.eql([1, 3]);
      const noPerson = await request(application).get('/api/projects?mine=true').set('Authorization', 'Bearer token_03_admin').expect(200);
      noPerson.body.should.eql([]);
    });
  });

  describe('the text search is bounded (#786)', () => {
    const long = 'a'.repeat(1001);
    const cases: Array<[string, string]> = [
      ['PRY-E7', `/api/projects?search=${long}`],
      ['PRY-E7', `/api/projects/counts?search=${long}`],
      ['REQ-E22', `/api/requirements?search=${long}`],
      ['REQ-E22', `/api/requirements/counts?search=${long}`],
      ['TAR-E17', `/api/objectives?search=${long}`],
      ['TAR-E17', `/api/objectives/counts?search=${long}`],
      ['TAR-E17', `/api/objectives?projectName=${long}`],
    ];
    for (const [id, path] of cases) {
      it(`[${id}] ${path.split('?')[0]} with a text of 1001 characters answers 400 invalid_fields`, async () => {
        const response = await request(application).get(path).set('Authorization', USER).expect(400);
        response.body.code.should.equal('invalid_fields');
      });
    }

    it('[PRY-03] [REQ-22] [TAR-16] a text of 1000 characters is searched', async () => {
      const text = 'a'.repeat(1000);
      for (const path of ['/api/projects', '/api/requirements', '/api/objectives']) {
        const response = await request(application).get(`${path}?search=${text}`).set('Authorization', USER).expect(200);
        response.body.should.eql([]);
      }
    });
  });

  describe('GET /api/projects/counts', () => {
    it('[PRY-18] counts each state and each type, each group with the other filters and the search', async () => {
      const response = await request(application)
        .get('/api/projects/counts?state=activo&type=interno&search=a')
        .set('Authorization', USER)
        .expect(200);
      // State: with type=interno and the search (Alfa activo, Beta analisis), never with state=activo.
      response.body.state.should.eql({ analisis: 1, activo: 1, inactivo: 0, finalizado: 0, cancelado: 0 });
      // Type: with state=activo and the search (Zeta comercial, Alfa interno).
      response.body.type.should.eql({ interno: 1, comercial: 1, investigacion: 0, propuesta: 0 });
    });

    it('[PRY-E14] an external user receives 403 access_denied', async () => {
      const response = await request(application).get('/api/projects/counts').set('Authorization', 'Bearer token_04_external_user').expect(403);
      response.body.code.should.equal('access_denied');
    });
  });

  describe('GET /api/requirements', () => {
    it('[REQ-22] filters by several types (sin tipo included) and several priorities', async () => {
      const byType = await request(application).get('/api/requirements?type=sin_tipo,incidencia&sort=oldest').set('Authorization', USER).expect(200);
      ids(byType).should.eql([102, 103, 105]);
      const byPriority = await request(application).get('/api/requirements?priority=urgente,alta&sort=oldest').set('Authorization', USER).expect(200);
      ids(byPriority).should.eql([101, 102]);
    });

    it('[REQ-22] filters by responsible and each row brings all its responsible people', async () => {
      const response = await request(application).get('/api/requirements?personId=1').set('Authorization', USER).expect(200);
      ids(response).should.eql([101]);
      response.body[0].responsiblePeople.map((p: any) => p.id).sort().should.eql([1, 2]);
    });

    it('[REQ-22] «#n» is only requirement n; only digits, that id or the titles that contain them; other text, the title', async () => {
      const hash = await request(application).get('/api/requirements?search=%23101').set('Authorization', USER).expect(200);
      ids(hash).should.eql([101]);
      const digits = await request(application).get('/api/requirements?search=101&sort=oldest').set('Authorization', USER).expect(200);
      ids(digits).should.eql([101, 102]);
      const text = await request(application).get('/api/requirements?search=LOGIN&sort=oldest').set('Authorization', USER).expect(200);
      ids(text).should.eql([101, 103]);
      const huge = await request(application).get('/api/requirements?search=%2399999999999').set('Authorization', USER).expect(200);
      huge.body.should.eql([]);
    });

    it('[REQ-22] sorts by most recent, oldest, project (A–Z), state in its cycle and priority, the most recent first at equal value', async () => {
      const sorted = async (sort: string) =>
        ids(await request(application).get(`/api/requirements?sort=${sort}`).set('Authorization', USER).expect(200));
      (await sorted('recent')).should.eql([105, 104, 103, 102, 101]);
      (await sorted('oldest')).should.eql([101, 102, 103, 104, 105]);
      // Alfa (101), Beta (103), Zeta (105, 104, 102).
      (await sorted('project')).should.eql([101, 103, 105, 104, 102]);
      // analisis, desarrollo (105, 101), revision, resuelto.
      (await sorted('state')).should.eql([102, 105, 101, 103, 104]);
      (await sorted('priority')).should.eql([101, 102, 105, 103, 104]);
    });

    for (const query of ['state=analisis,viejo', 'type=otra', 'priority=altisima', 'sort=totalMinutes', 'personId=abc']) {
      it(`[REQ-E22] ${query} answers 400 invalid_fields, in the list and in the counts`, async () => {
        for (const path of ['/api/requirements', '/api/requirements/counts']) {
          if (path.endsWith('counts') && query.startsWith('sort')) continue;
          const response = await request(application).get(`${path}?${query}`).set('Authorization', USER).expect(400);
          response.body.code.should.equal('invalid_fields');
          response.body.message.should.startWith('Invalid field - ');
        }
      });
    }

    it('[REQ-E15] a non-numeric requirement id answers 500 internal_error', async () => {
      const response = await request(application).get('/api/requirements/abc').set('Authorization', USER).expect(500);
      response.body.code.should.equal('internal_error');
    });
  });

  describe('GET /api/requirements/counts', () => {
    it('[REQ-42] counts each state, type (with sin tipo) and priority, each group with the other filters and the search', async () => {
      const response = await request(application)
        .get('/api/requirements/counts?state=desarrollo&priority=media,urgente&projectId=1')
        .set('Authorization', USER)
        .expect(200);
      // State: projectId=1 and priority media/urgente → 105 (desarrollo).
      response.body.state.should.eql({ analisis: 0, planificacion: 0, en_cola: 0, desarrollo: 1, revision: 0, resuelto: 0, cancelado: 0 });
      // Type: projectId=1, state desarrollo, priority → 105 without type.
      response.body.type.should.eql({ funcionalidad: 0, mejora: 0, incidencia: 0, otro: 0, sin_tipo: 1 });
      // Priority: projectId=1 and state desarrollo → 105 media.
      response.body.priority.should.eql({ sin_prioridad: 0, baja: 0, media: 1, alta: 0, urgente: 0 });
    });

    it('[REQ-42] the search counts too', async () => {
      const response = await request(application).get('/api/requirements/counts?search=login').set('Authorization', USER).expect(200);
      response.body.state.desarrollo.should.equal(1);
      response.body.state.revision.should.equal(1);
      response.body.state.analisis.should.equal(0);
    });

    it('[REQ-E11] an external user receives 403 access_denied', async () => {
      const response = await request(application).get('/api/requirements/counts').set('Authorization', 'Bearer token_04_external_user').expect(403);
      response.body.code.should.equal('access_denied');
    });
  });

  describe('GET /api/objectives', () => {
    it('[TAR-16] filters by several areas and by finish, from the team\'s current day', async () => {
      const byArea = await request(application).get('/api/objectives?area=diseño,gestion&sort=id').set('Authorization', USER).expect(200);
      ids(byArea).should.eql([202, 203]);
      const finish = async (value: string) =>
        ids(await request(application).get(`/api/objectives?finish=${value}&sort=id`).set('Authorization', USER).expect(200));
      (await finish('vencida')).should.eql([201]);
      (await finish('proximos_7_dias')).should.eql([202, 203]);
      (await finish('mas_adelante')).should.eql([204]);
      (await finish('sin_fecha')).should.eql([205]);
      (await finish('vencida,sin_fecha')).should.eql([201, 205]);
    });

    it('[TAR-16] the text: «#n» only task n; digits, the id or the titles; other text, the title or the project name', async () => {
      const hash = await request(application).get('/api/objectives?search=%23201').set('Authorization', USER).expect(200);
      ids(hash).should.eql([201]);
      const digits = await request(application).get('/api/objectives?search=201&sort=id').set('Authorization', USER).expect(200);
      ids(digits).should.eql([201, 205]);
      const byProject = await request(application).get('/api/objectives?search=ALFA').set('Authorization', USER).expect(200);
      ids(byProject).should.eql([202]);
    });

    it('[TAR-16] sorts by project name (A–Z) and by estimated finish (closest first, without a date last), most recent first at equal value', async () => {
      const byProject = await request(application).get('/api/objectives?sort=projectName').set('Authorization', USER).expect(200);
      ids(byProject).should.eql([202, 204, 205, 203, 201]);
      const byFinish = await request(application).get('/api/objectives?sort=estimatedFinishDate').set('Authorization', USER).expect(200);
      ids(byFinish).should.eql([201, 202, 203, 204, 205]);
    });

    it('[TAR-17] a limit from 1 to 50 is kept; a larger one gives up to 200', async () => {
      const two = await request(application).get('/api/objectives?limit=2&page=2&sort=id').set('Authorization', USER).expect(200);
      ids(two).should.eql([203, 204]);
      const fifty = await request(application).get('/api/objectives?limit=50').set('Authorization', USER).expect(200);
      fifty.body.length.should.equal(5);
      const more = await request(application).get('/api/objectives?limit=51').set('Authorization', USER).expect(200);
      more.body.length.should.equal(5);
    });

    it('[TAR-20] the responsible filter brings only that person\'s tasks, each with all its responsible people', async () => {
      const response = await request(application).get('/api/objectives?personId=1').set('Authorization', USER).expect(200);
      ids(response).should.eql([201]);
      response.body[0].persons.map((p: any) => p.id).sort().should.eql([1, 2]);
      const ignored = await request(application).get('/api/objectives?personId=2&visibilityLevel=public&sort=id').set('Authorization', USER).expect(200);
      ids(ignored).should.eql([201, 203]);
    });

    for (const query of ['area=diseño,cocina', 'finish=ayer']) {
      it(`[TAR-E17] ${query} answers 400 invalid_fields, in the list and in the counts`, async () => {
        for (const path of ['/api/objectives', '/api/objectives/counts']) {
          const response = await request(application).get(`${path}?${encodeURI(query)}`).set('Authorization', USER).expect(400);
          response.body.code.should.equal('invalid_fields');
          response.body.message.should.startWith('Invalid field - ');
        }
      });
    }
  });

  describe('GET /api/objectives/counts', () => {
    it('[TAR-34] counts each state, area and finish, each group with the other filters and the search', async () => {
      const response = await request(application)
        .get(`/api/objectives/counts?state=activo&area=desarrollo&finish=vencida&search=${encodeURIComponent('tarea')}`)
        .set('Authorization', USER)
        .expect(200);
      // State: area desarrollo + vencida → 201 (activo).
      response.body.state.should.eql({ backlog: 0, activo: 1, en_revision: 0, finalizado: 0, cancelado: 0 });
      // Area: activo + vencida → 201 (desarrollo).
      response.body.area.should.eql({ 'diseño': 0, desarrollo: 1, gestion: 0, investigacion: 0 });
      // Finish: activo + desarrollo → 201 (vencida).
      response.body.finish.should.eql({ vencida: 1, proximos_7_dias: 0, mas_adelante: 0, sin_fecha: 0 });
    });

    it('[TAR-34] without filters every finish is counted from the team\'s current day', async () => {
      const response = await request(application).get('/api/objectives/counts').set('Authorization', USER).expect(200);
      response.body.finish.should.eql({ vencida: 1, proximos_7_dias: 2, mas_adelante: 1, sin_fecha: 1 });
      should(response.body.state.activo).equal(2);
    });

    it('[TAR-E15] an external user receives 403 access_denied', async () => {
      const response = await request(application).get('/api/objectives/counts').set('Authorization', 'Bearer token_04_external_user').expect(403);
      response.body.code.should.equal('access_denied');
    });
  });
});
