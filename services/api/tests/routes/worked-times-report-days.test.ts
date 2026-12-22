import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import { Objective, Person, Project, Requirement, UnworkedTime, User, WorkedTime } from '@jiku/models';

/**
 * #791: both hours reports give, in every grouped row, the minutes of each day of the range that has
 * loads (`days`, oldest first, `YYYY-MM-DD` as stored), besides the totals they already gave.
 */
describe('GET /api/worked-times/report/by-person and by-project — minutes per day (#791)', () => {
  let application: Application;

  const range = { dateFrom: '2026-10-19', dateTo: '2026-10-25' };

  before(async () => {
    application = start();
    await User.create({ id: 'zitadel-sub-01', name: 'User 01', username: 'user01', email: 'user01@mail.com' });
    await Promise.all([
      Person.create({ id: 1, firstName: 'Ana', lastName: 'Admin', enabled: true, mustChargeWorkedTime: true, initDate: new Date('2024-01-01') }),
      Person.create({ id: 2, firstName: 'Uriel', lastName: 'Usuario', enabled: true, mustChargeWorkedTime: true, initDate: new Date('2024-01-01') }),
      Project.create({ id: 1, code: 'ALPHA', name: 'Proyecto Alpha', type: 'comercial', status: 'activo', priority: 5, initDate: new Date(), createdBy: 'zitadel-sub-01' }),
    ]);
    await Requirement.create({
      id: 1, title: 'Requisito X', description: 'Desc', type: 'funcionalidad', priority: 'alta', state: 'analisis',
      estimatedFinishDate: '2026-12-01', projectId: 1, tags: null, createdBy: 'zitadel-sub-01',
    });
    await Objective.create({
      id: 1, title: 'Tarea A', state: 'activo', area: 'desarrollo', priority: 1, projectId: 1,
      createdBy: 'zitadel-sub-01', visibilityLevel: 'public', requirementId: 1,
    });
    // Ana: task A on Monday 19 (two loads) and Wednesday 21; project only on Monday 19;
    // direct requirement on Tuesday 20; out of the range on Monday 26.
    await WorkedTime.bulkCreate([
      { date: '2026-10-19', minutes: 120, projectId: 1, personId: 1, objectiveId: 1 },
      { date: '2026-10-19', minutes: 60, projectId: 1, personId: 1, objectiveId: 1 },
      { date: '2026-10-21', minutes: 90, projectId: 1, personId: 1, objectiveId: 1 },
      { date: '2026-10-19', minutes: 30, projectId: 1, personId: 1, objectiveId: null },
      { date: '2026-10-20', minutes: 45, projectId: 1, personId: 1, objectiveId: null, requirementId: 1 },
      { date: '2026-10-26', minutes: 300, projectId: 1, personId: 1, objectiveId: 1 },
      // Uriel: project only on Monday 19 and Thursday 22; task A on Thursday 22.
      { date: '2026-10-19', minutes: 200, projectId: 1, personId: 2, objectiveId: null },
      { date: '2026-10-22', minutes: 100, projectId: 1, personId: 2, objectiveId: null },
      { date: '2026-10-22', minutes: 50, projectId: 1, personId: 2, objectiveId: 1 },
    ]);
    // Ana: absences on Tuesday 20 (two reasons) and Friday 23.
    await UnworkedTime.bulkCreate([
      { date: '2026-10-20', minutes: 120, personId: 1, reason: 'tramite' },
      { date: '2026-10-20', minutes: 60, personId: 1, reason: 'medico' },
      { date: '2026-10-23', minutes: 360, personId: 1, reason: 'vacaciones' },
    ]);
  });

  after(async () => {
    await UnworkedTime.destroy({ where: {} });
    await WorkedTime.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Person.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await User.destroy({ where: {} });
  });

  it('[HOR-14] gives each person, project, task or requirement and «Ausencia» its minutes of each day with loads', async () => {
    const response = await request(application)
      .get('/api/worked-times/report/by-person')
      .query(range)
      .set('Authorization', 'Bearer token_01_user')
      .expect(200);

    const ana = response.body.find((p: any) => p.personId === 1);
    // The totals do not change: 120 + 60 + 90 + 30 + 45 worked, 540 absent.
    ana.totalMinutes.should.equal(885);
    ana.days.should.eql([
      { date: '2026-10-19', minutes: 210 },
      { date: '2026-10-20', minutes: 225 },
      { date: '2026-10-21', minutes: 90 },
      { date: '2026-10-23', minutes: 360 },
    ]);

    const alpha = ana.projects.find((p: any) => p.projectId === 1);
    alpha.totalMinutes.should.equal(345);
    alpha.days.should.eql([
      { date: '2026-10-19', minutes: 210 },
      { date: '2026-10-20', minutes: 45 },
      { date: '2026-10-21', minutes: 90 },
    ]);
    // One row per destination, whatever the number of days it has.
    alpha.objectives.filter((o: any) => o.objectiveId === 1).should.have.length(1);
    const task = alpha.objectives.find((o: any) => o.objectiveId === 1);
    task.totalMinutes.should.equal(270);
    task.days.should.eql([
      { date: '2026-10-19', minutes: 180 },
      { date: '2026-10-21', minutes: 90 },
    ]);
    const projectOnly = alpha.objectives.find((o: any) => o.objectiveId === null && o.requirementId === null);
    projectOnly.days.should.eql([{ date: '2026-10-19', minutes: 30 }]);
    const direct = alpha.objectives.find((o: any) => o.objectiveId === null && o.requirementId === 1);
    direct.days.should.eql([{ date: '2026-10-20', minutes: 45 }]);

    const absence = ana.projects.find((p: any) => p.projectCode === 'AUS');
    absence.projectName.should.equal('Ausencia');
    absence.totalMinutes.should.equal(540);
    absence.days.should.eql([
      { date: '2026-10-20', minutes: 180 },
      { date: '2026-10-23', minutes: 360 },
    ]);
    absence.objectives.should.have.length(1);
    absence.objectives[0].days.should.eql(absence.days);

    const uriel = response.body.find((p: any) => p.personId === 2);
    uriel.totalMinutes.should.equal(350);
    uriel.days.should.eql([
      { date: '2026-10-19', minutes: 200 },
      { date: '2026-10-22', minutes: 150 },
    ]);
  });

  it('[HOR-15] gives each project, task or requirement and person its minutes of each day with loads', async () => {
    const response = await request(application)
      .get('/api/worked-times/report/by-project')
      .query(range)
      .set('Authorization', 'Bearer token_01_user')
      .expect(200);

    response.body.should.have.length(1);
    const alpha = response.body[0];
    alpha.totalMinutes.should.equal(695);
    alpha.days.should.eql([
      { date: '2026-10-19', minutes: 410 },
      { date: '2026-10-20', minutes: 45 },
      { date: '2026-10-21', minutes: 90 },
      { date: '2026-10-22', minutes: 150 },
    ]);

    alpha.objectives.filter((o: any) => o.objectiveId === 1).should.have.length(1);
    const task = alpha.objectives.find((o: any) => o.objectiveId === 1);
    task.totalMinutes.should.equal(320);
    task.days.should.eql([
      { date: '2026-10-19', minutes: 180 },
      { date: '2026-10-21', minutes: 90 },
      { date: '2026-10-22', minutes: 50 },
    ]);
    // One person per row of the task, with their own days.
    task.persons.should.have.length(2);
    task.persons.find((p: any) => p.personId === 1).should.containDeep({
      totalMinutes: 270,
      days: [{ date: '2026-10-19', minutes: 180 }, { date: '2026-10-21', minutes: 90 }],
    });
    task.persons.find((p: any) => p.personId === 2).days.should.eql([{ date: '2026-10-22', minutes: 50 }]);

    const direct = alpha.objectives.find((o: any) => o.objectiveId === null && o.requirementId === 1);
    direct.days.should.eql([{ date: '2026-10-20', minutes: 45 }]);

    // The hours with neither task nor requirement, as persons of the project: one per person, all days summed.
    alpha.persons.should.have.length(2);
    const uriel = alpha.persons.find((p: any) => p.personId === 2);
    uriel.totalMinutes.should.equal(300);
    uriel.days.should.eql([
      { date: '2026-10-19', minutes: 200 },
      { date: '2026-10-22', minutes: 100 },
    ]);
    alpha.persons.find((p: any) => p.personId === 1).days.should.eql([{ date: '2026-10-19', minutes: 30 }]);

    // No absences in the report by project (HOR-15).
    response.body.find((p: any) => p.projectCode === 'AUS' || p.projectId === 0)?.should.be.undefined();
  });
});
