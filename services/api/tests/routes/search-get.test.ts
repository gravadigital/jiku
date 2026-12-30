import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import { Client, Objective, Project, Requirement, User } from '@jiku/models';

/**
 * The global search of the manager (#787): `GET /api/search` finds projects, requirements, tasks
 * and actors without case or accents, the exact match and the open ones first, up to five per group.
 */
describe('GET /api/search (#787)', () => {
  let application: Application;
  const USER = 'Bearer token_01_user';
  const ADMIN = 'Bearer token_03_admin';

  const search = (q: string, token = USER) =>
    request(application).get(`/api/search?q=${encodeURIComponent(q)}`).set('Authorization', token);
  const ids = (group: { items: { id: number }[] }) => group.items.map((item) => item.id);

  before(async () => {
    application = start();
    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' });
    await Client.bulkCreate([
      { id: 1, name: 'Diseño Gráfico SA' },
      { id: 2, name: 'Diseno' },
      { id: 3, name: 'Acme' },
      { id: 4, name: 'Cotización Express' },
      { id: 5, name: 'Acme Diseño' },
    ]);
    const project = (id: number, fields: any) => ({
      id,
      priority: 1,
      originId: 1,
      type: 'comercial',
      createdBy: 'zitadel-sub-01',
      initDate: new Date('2026-01-01'),
      createdAt: new Date(Date.UTC(2026, 0, id)),
      ...fields,
    });
    await Project.bulkCreate([
      project(1, { name: 'Rediseño del portal', code: 'PORT', status: 'finalizado', clientId: 1 }),
      project(2, { name: 'Diseño de marca', code: 'MARCA', status: 'activo', clientId: 1 }),
      project(3, { name: 'App móvil', code: 'DISENO', status: 'cancelado', clientId: 2 }),
      project(4, { name: 'Diseño interno', code: 'INT', status: 'analisis' }),
      project(5, { name: 'Sin relación', code: 'X1', status: 'activo', clientId: 3 }),
      project(6, { name: '100% listo_ya', code: 'PCT', status: 'activo' }),
    ]);
    const requirement = (id: number, fields: any) => ({
      id,
      description: 'd',
      projectId: 2,
      createdBy: 'zitadel-sub-01',
      createdAt: new Date(Date.UTC(2026, 0, id - 100)),
      ...fields,
    });
    await Requirement.bulkCreate([
      requirement(101, { title: 'Cotización del diseño', state: 'resuelto' }),
      requirement(102, { title: 'COTIZACION urgente', state: 'desarrollo', visibility: 'internal' }),
      requirement(103, { title: 'Otra cotizacion', state: 'cancelado' }),
      requirement(104, { title: 'Pedido 101', state: 'analisis' }),
      requirement(105, { title: 'cotización 5', state: 'analisis' }),
      requirement(106, { title: 'cotización 6', state: 'revision' }),
      requirement(107, { title: 'cotización 7', state: 'en_cola' }),
    ]);
    const task = (id: number, fields: any) => ({
      id,
      description: 'd',
      area: 'desarrollo',
      priority: 1,
      projectId: 4,
      createdBy: 'zitadel-sub-01',
      createdAt: new Date(Date.UTC(2026, 0, id - 200)),
      ...fields,
    });
    await Objective.bulkCreate([
      task(201, { title: 'Maquetar diseño', state: 'finalizado' }),
      task(202, { title: 'Revisar diseno', state: 'backlog', visibility: 'internal' }),
      task(203, { title: 'Ajustes de DISEÑO', state: 'cancelado' }),
      task(204, { title: 'Tarea 201', state: 'en_revision' }),
    ]);
  });

  after(async () => {
    await Objective.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await Client.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  it('[BSQ-10] answers the four groups of projects, requirements, tasks and actors to a team member', async () => {
    const response = await search('diseño').expect(200);
    Object.keys(response.body).sort().should.eql(['clients', 'projects', 'requirements', 'tasks']);
    for (const key of Object.keys(response.body)) {
      response.body[key].should.have.properties(['items', 'hasMore']);
    }
    await search('diseño', ADMIN).expect(200);
  });

  it('[BSQ-03] finds projects by name or code in any state, with name, code, actor and state', async () => {
    const response = await search('marca').expect(200);
    response.body.projects.items.should.eql([
      { id: 2, name: 'Diseño de marca', code: 'MARCA', status: 'activo', client: { id: 1, name: 'Diseño Gráfico SA' } },
    ]);
    ids((await search('port').expect(200)).body.projects).should.eql([1]);
    // A finished project is found too; a project without actor answers `client: null`.
    ids((await search('interno').expect(200)).body.projects).should.eql([4]);
    (await search('interno').expect(200)).body.projects.items[0].should.have.property('client', null);
  });

  it('[BSQ-06] puts the code equal to the text first, then the open projects, then the newest', async () => {
    // «diseno» is the code of 3 (cancelled) and in the names of 1 (finished), 2 (active) and 4 (analysis).
    ids((await search('diseno').expect(200)).body.projects).should.eql([3, 4, 2, 1]);
    ids((await search('DiSeNo').expect(200)).body.projects).should.eql([3, 4, 2, 1]);
  });

  it('[BSQ-12] finds without case or accents: «diseno» finds «Diseño» and «COTIZACION» finds «cotización»', async () => {
    ids((await search('diseno').expect(200)).body.tasks).should.eql([202, 203, 201]);
    ids((await search('DISEÑO').expect(200)).body.tasks).should.eql([202, 203, 201]);
    // «Cotización 5/6/7» (open) and «Otra cotizacion» (closed) come before «Cotización del diseño».
    ids((await search('COTIZACION').expect(200)).body.requirements).should.eql([107, 106, 105, 102, 103]);
    ids((await search('cotización del').expect(200)).body.requirements).should.eql([101]);
    ids((await search('cotizacion').expect(200)).body.clients).should.eql([4]);
  });

  it('[BSQ-04] finds requirements by title or by number with or without «#», in any state and visibility', async () => {
    const response = await search('urgente').expect(200);
    response.body.requirements.items.should.eql([
      { id: 102, title: 'COTIZACION urgente', state: 'desarrollo', project: { id: 2, name: 'Diseño de marca' } },
    ]);
    ids((await search('#103').expect(200)).body.requirements).should.eql([103]);
    ids((await search('103').expect(200)).body.requirements).should.eql([103]);
  });

  it('[BSQ-05] finds tasks by title or by number with or without «#», in any state and visibility', async () => {
    const response = await search('#203').expect(200);
    response.body.tasks.items.should.eql([
      { id: 203, title: 'Ajustes de DISEÑO', state: 'cancelado', project: { id: 4, name: 'Diseño interno' } },
    ]);
    ids((await search('202').expect(200)).body.tasks).should.eql([202]);
  });

  it('[BSQ-06] puts the number equal to the text first, then the open ones, then the newest', async () => {
    // «101» is requirement 101 (resolved) and in the title of 104 (open); task 201 is finished and 204 open.
    ids((await search('101').expect(200)).body.requirements).should.eql([101, 104]);
    ids((await search('201').expect(200)).body.tasks).should.eql([201, 204]);
    // Without an exact match: the open ones (newest first), then the closed ones.
    ids((await search('cotizacion').expect(200)).body.requirements).should.eql([107, 106, 105, 102, 103]);
  });

  it('[BSQ-08] tells a group that has more than five results', async () => {
    const response = await search('cotizacion').expect(200);
    response.body.requirements.items.should.have.length(5);
    response.body.requirements.hasMore.should.be.true();
    response.body.projects.hasMore.should.be.false();
  });

  it('[BSQ-11] finds actors by name, with their number of projects, the exact name first and then A–Z', async () => {
    const response = await search('diseno').expect(200);
    // «Diseno» equals the text, so it goes before «Acme Diseño», which comes first in A–Z.
    response.body.clients.items.should.eql([
      { id: 2, name: 'Diseno', projectCount: 1 },
      { id: 5, name: 'Acme Diseño', projectCount: 0 },
      { id: 1, name: 'Diseño Gráfico SA', projectCount: 2 },
    ]);
    ids((await search('DISEÑO').expect(200)).body.clients).should.eql([2, 5, 1]);
    ids((await search('acme').expect(200)).body.clients).should.eql([3, 5]);
  });

  it('takes «%» and «_» of the text literally', async () => {
    ids((await search('0% l').expect(200)).body.projects).should.eql([6]);
    ids((await search('o_y').expect(200)).body.projects).should.eql([6]);
    ids((await search('%%').expect(200)).body.projects).should.eql([]);
  });

  describe('[BSQ-E1] without role user or admin', () => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      it(`answers 403 access_denied to ${token}, before validating the parameters`, async () => {
        const response = await request(application).get('/api/search').set('Authorization', `Bearer ${token}`).expect(403);
        response.body.should.eql({ code: 'access_denied', message: 'Access denied' });
      });
    }
  });

  describe('[BSQ-E2] without text or with less than 2 characters', () => {
    for (const query of ['', '?q=', '?q=a', '?q=%20a%20', `?q=${'a'.repeat(201)}`]) {
      it(`answers 400 invalid_fields to «${query.slice(0, 12)}»`, async () => {
        const response = await request(application).get(`/api/search${query}`).set('Authorization', USER).expect(400);
        response.body.code.should.equal('invalid_fields');
        response.body.message.should.startWith('Invalid field - ');
      });
    }
  });
});
