import 'mocha';
import 'should';
import { spawnSync } from 'child_process';
import path from 'path';
import * as sinon from 'sinon';
import request from 'supertest';
import { Application } from 'express';
import {
  Objective, Person, PersonObjective, PersonRequirement, Project, Requirement, UnworkedTime, User, WorkedTime,
} from '@jiku/models';
import { start } from '../mocks/app';
import {
  DEFAULT_TIME_ZONE, addDays, assertTimeZoneConfig, dayIn, startOfDayIn, startOfLastDays, teamTimeZone,
} from '../../lib/utils/team-time-zone';

/**
 * #708 (DEC-31): the api counts the team's current day in the team time zone (`JIKU_TIME_ZONE`,
 * default `America/Argentina/Buenos_Aires`), not in UTC nor in the server's time.
 *
 * The clock is fixed with sinon (only `Date`, so the database driver's timers keep running) at
 * Monday 2026-11-30 22:00 in Buenos Aires = Tuesday 2026-12-01 01:00 UTC: the team's day is still
 * 2026-11-30 and its month still November, while UTC is already December. Every edge below sits on
 * 00:00 of a Buenos Aires day (03:00 UTC), where the team's calendar and a rolling N × 24 hours
 * disagree.
 */
const NOW = '2026-12-01T01:00:00Z';
const BA = 'America/Argentina/Buenos_Aires';
const SUB = 'zitadel-sub-01';

describe('#708 · the team time zone in the api', () => {
  let application: Application;
  let clock: sinon.SinonFakeTimers | undefined;

  before(async () => {
    application = start();
    await User.create({ id: SUB, name: 'User 01', username: 'user01', email: 'user01@mail.com' });
    await Person.create({
      id: 1, firstName: 'Juan', lastName: 'Pérez', enabled: true, mustChargeWorkedTime: true,
      initDate: new Date('2024-01-01'), userId: SUB,
    });
    await Project.create({
      id: 1, code: 'P708', name: 'Proyecto 708', type: 'comercial', status: 'activo', priority: 1,
      initDate: new Date('2026-01-01'), createdBy: SUB,
    });
  });

  afterEach(() => {
    clock?.restore();
    clock = undefined;
  });

  after(async () => {
    await WorkedTime.destroy({ where: {} });
    await UnworkedTime.destroy({ where: {} });
    await PersonObjective.destroy({ where: {} });
    await PersonRequirement.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await Person.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  function at(instant: string) {
    clock = sinon.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });
  }

  const get = (path: string) =>
    request(application).get(path).query({ personId: 1 })
      .set('Accept', 'application/json').set('Authorization', 'Bearer token_01_user').expect(200);

  describe('the calendar helpers', () => {
    it('[NFR-12] [708-AC-01] the day, its start and «los últimos N días» are the team zone ones', () => {
      const now = new Date(NOW);
      dayIn(now, BA).should.equal('2026-11-30');
      dayIn(now, 'UTC').should.equal('2026-12-01');
      addDays('2026-03-03', -10).should.equal('2026-02-21');
      startOfDayIn('2026-11-23', BA).toISOString().should.equal('2026-11-23T03:00:00.000Z');
      startOfDayIn('2026-11-23', 'UTC').toISOString().should.equal('2026-11-23T00:00:00.000Z');
      // A zone with daylight saving time: Madrid is UTC+1 in winter and UTC+2 in summer.
      startOfDayIn('2026-07-01', 'Europe/Madrid').toISOString().should.equal('2026-06-30T22:00:00.000Z');
      startOfLastDays(7, BA, now).toISOString().should.equal('2026-11-23T03:00:00.000Z');
      startOfLastDays(10, BA, now).toISOString().should.equal('2026-11-20T03:00:00.000Z');
    });
  });

  describe('startup', () => {
    it('[ASG-E10] a JIKU_TIME_ZONE that is not a zone name stops the api, naming the variable', () => {
      (() => assertTimeZoneConfig({ JIKU_TIME_ZONE: 'Mars/Olympus' })).should.throw(/JIKU_TIME_ZONE/);
      (() => assertTimeZoneConfig({ JIKU_TIME_ZONE: '-03:00' })).should.throw(/JIKU_TIME_ZONE/);
      (() => assertTimeZoneConfig({ JIKU_TIME_ZONE: 'UTC' })).should.not.throw();
      teamTimeZone({}).should.equal(DEFAULT_TIME_ZONE);
      teamTimeZone({ JIKU_TIME_ZONE: '  ' }).should.equal(DEFAULT_TIME_ZONE);
      teamTimeZone({ JIKU_TIME_ZONE: 'Europe/Madrid' }).should.equal('Europe/Madrid');
    });

    it('[ASG-E10] the api process does not start with an invalid JIKU_TIME_ZONE, and says which variable', function () {
      this.timeout(60000);
      // The real entry point, with a valid authentication configuration so only the zone can stop it.
      const result = spawnSync(process.execPath, ['-r', 'ts-node/register', 'bin/index.ts'], {
        cwd: path.join(__dirname, '..', '..'),
        env: {
          PATH: process.env.PATH,
          TS_NODE_TRANSPILE_ONLY: 'true',
          IDENTITY_URL: 'http://127.0.0.1:9',
          IDENTITY_ISSUER: 'http://127.0.0.1:9',
          ZITADEL_PROJECT_ID: 'project',
          JIKU_TIME_ZONE: 'Mars/Olympus',
          SERVER_PORT: '0',
        },
        encoding: 'utf8',
        timeout: 50000,
      });
      result.status!.should.not.equal(0);
      (result.stdout + result.stderr).should.match(/JIKU_TIME_ZONE no es una zona horaria válida: «Mars\/Olympus»/);
    });
  });

  describe('the time-entry targets: «los últimos 7 días» (HOR-10)', () => {
    before(async () => {
      const base = { description: 'x', priority: 'sin_prioridad', projectId: 1, tags: null, createdBy: SUB };
      await Requirement.bulkCreate([
        // 00:00 of today − 7 in Buenos Aires: inside. A rolling 7 × 24 h (from 2026-11-24T01:00Z) left it out.
        { id: 701, title: 'Resuelto hoy − 7', state: 'resuelto', finishedAt: new Date('2026-11-23T03:00:00Z'), ...base },
        // 23:59 of today − 8 in Buenos Aires (already today − 7 in UTC): outside.
        { id: 702, title: 'Resuelto hoy − 8', state: 'resuelto', finishedAt: new Date('2026-11-23T02:59:00Z'), ...base },
      ]);
      await PersonRequirement.bulkCreate([
        { personId: 1, requirementId: 701, isLeader: true },
        { personId: 1, requirementId: 702, isLeader: true },
      ]);
      const task = { area: 'desarrollo', priority: 1, projectId: 1, createdBy: SUB, visibilityLevel: 'public' };
      await Objective.bulkCreate([
        { id: 701, title: 'Finalizada hoy − 7', state: 'finalizado', finishedAt: new Date('2026-11-23T03:00:00Z'), ...task },
        { id: 702, title: 'Finalizada hoy − 8', state: 'finalizado', finishedAt: new Date('2026-11-23T02:59:00Z'), ...task },
      ]);
      await PersonObjective.bulkCreate([
        { personId: 1, objectiveId: 701, isLeader: false, active: true },
        { personId: 1, objectiveId: 702, isLeader: false, active: true },
      ]);
    });

    it('[HOR-10] [708-AC-01] at 22:00 in Buenos Aires a requirement resolved on today − 7 is offered and one resolved on today − 8 is not', async () => {
      at(NOW);
      const response = await get('/api/worked-times/person-requirements');
      const ids = response.body.map((r: { id: number }) => r.id);
      ids.should.containEql(701);
      ids.should.not.containEql(702);
    });

    it('[HOR-10] [708-AC-01] at 22:00 in Buenos Aires a task finished on today − 7 is offered and one finished on today − 8 is not', async () => {
      at(NOW);
      const response = await get('/api/worked-times/person-objectives');
      const ids = response.body.map((o: { id: number }) => o.id);
      ids.should.containEql(701);
      ids.should.not.containEql(702);
    });
  });

  describe('the deadline to delete an absence (AUS-06, AUS-E7)', () => {
    const ids = { inside: 0, outside: 0 };

    before(async () => {
      const absence = { date: '2026-11-20', minutes: 60, reason: 'medico', personId: 1 };
      // 00:00 of today − 10 in Buenos Aires: inside. A rolling 10 × 24 h (from 2026-11-21T01:00Z) refused it.
      const inside = new Date('2026-11-20T03:00:00Z');
      // 23:59 of today − 11 in Buenos Aires: outside.
      const outside = new Date('2026-11-20T02:59:00Z');
      ids.inside = (await UnworkedTime.create({ ...absence, createdAt: inside, updatedAt: inside })).id;
      ids.outside = (await UnworkedTime.create({ ...absence, createdAt: outside, updatedAt: outside })).id;
    });

    it('[AUS-E7] [708-AC-01] at 22:00 in Buenos Aires an absence created on today − 11 is refused with deadline_exceeded', async () => {
      at(NOW);
      const response = await request(application).delete(`/api/unworked-times/${ids.outside}`)
        .set('Authorization', 'Bearer token_01_user').expect(400);
      response.body.code.should.equal('deadline_exceeded');
      response.body.message.should.equal('Solo se pueden eliminar registros creados en los últimos 10 días');
    });

    it('[AUS-06] [708-AC-01] at 22:00 in Buenos Aires an absence created on today − 10 is deleted', async () => {
      at(NOW);
      await request(application).delete(`/api/unworked-times/${ids.inside}`)
        .set('Authorization', 'Bearer token_01_user').expect(200);
      (await UnworkedTime.findByPk(ids.inside) === null).should.be.true();
    });
  });

  describe('the current month of «Tareas por proyecto» (TAR-23)', () => {
    before(async () => {
      await Objective.create({
        id: 703, title: 'Tarea activa', state: 'activo', area: 'desarrollo', priority: 1, projectId: 1,
        createdBy: SUB, visibilityLevel: 'public',
      });
      await WorkedTime.bulkCreate([
        { date: new Date('2026-11-30T00:00:00Z'), minutes: 60, projectId: 1, personId: 1, objectiveId: 703 },
        { date: new Date('2026-11-01T00:00:00Z'), minutes: 30, projectId: 1, personId: 1, objectiveId: 703 },
        { date: new Date('2026-10-31T00:00:00Z'), minutes: 15, projectId: 1, personId: 1, objectiveId: 703 },
      ]);
    });

    it('[TAR-23] [708-AC-01] at 22:00 in Buenos Aires on November 30 the current month is still November', async () => {
      at(NOW);
      const response = await request(application).get('/api/projects/objectives-summary')
        .set('Authorization', 'Bearer token_01_user').expect(200);
      const project = response.body.find((p: { project: { id: number } }) => p.project.id === 1);
      project.monthWorkedMinutes.should.equal(90);
      project.totalWorkedMinutes.should.equal(105);
    });

    it('[TAR-23] at 00:00 in Buenos Aires on December 1 the current month is December', async () => {
      at('2026-12-01T03:00:00Z');
      const response = await request(application).get('/api/projects/objectives-summary')
        .set('Authorization', 'Bearer token_01_user').expect(200);
      const project = response.body.find((p: { project: { id: number } }) => p.project.id === 1);
      project.monthWorkedMinutes.should.equal(0);
    });
  });
});
