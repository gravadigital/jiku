import 'mocha';
import 'should';
import { QueryTypes } from 'sequelize';
import { join } from 'path';
import { initDb } from '../mocks/app';
import { sequelize } from '../../lib/models';

/**
 * `deploy/test/e2e-cleanup.js` (#704, 704-AC-02): the helper every end-to-end suite uses to remove
 * what it created in the database of `make up`. Proved here on the real schema the migrations
 * build: a project with everything that can hang from it, plus a client, a person and a user, all
 * go; another project and its rows stay.
 */
 
const { removeE2eData, projectsNamed, clientsNamed } = require(join(__dirname, '../../../../deploy/test/e2e-cleanup.js'));

async function query(sql: string, params: unknown[] = []): Promise<any[]> {
  return sequelize.query(sql, { bind: params, type: QueryTypes.RAW }).then(([rows]) => rows as any[]);
}

async function one(sql: string, params: unknown[] = []): Promise<number> {
  return (await query(sql, params))[0].id;
}

async function count(sql: string, params: unknown[]): Promise<number> {
  return Number((await query(sql, params))[0].count);
}

describe('e2e cleanup helper (#704)', () => {
  const marker = 'cleanup704';
  const user = 'sub-cleanup-704';
  let kept: number;

  before(async function () {
    this.timeout(60000);
    await initDb();
    await query('INSERT INTO users (id, name, username, email) VALUES ($1, \'Limpieza\', \'limpieza704\', \'l704@t.local\')', [user]);
  });

  after(async () => {
    await query('DELETE FROM projects WHERE id = $1', [kept]);
    await query('DELETE FROM users WHERE id = $1', [user]);
  });

  /** A project with a requirement, a task, comments, attachments, hours, an allocation and a permission. */
  async function projectWithEverything(name: string, personId: number): Promise<number> {
    const project = await one(
      `INSERT INTO projects (name, code, status, type, init_date, created_by, created_at, updated_at)
       VALUES ($1, 'C704', 'activo', 'comercial', now(), $2, now(), now()) RETURNING id`, [name, user]);
    const requirement = await one(
      `INSERT INTO requirements (title, description, state, project_id, created_by, created_at, updated_at)
       VALUES ('R', 'd', 'analisis', $1, $2, now(), now()) RETURNING id`, [project, user]);
    const reqComment = await one(
      `INSERT INTO requirement_activity (requirement_id, type_of_activity, previous_value, new_value, changed_by, created_at, updated_at)
       VALUES ($1, 'comment', '', 'c', $2, now(), now()) RETURNING id`, [requirement, user]);
    const task = await one(
      `INSERT INTO objectives (title, area, priority, project_id, requirement_id, created_by, created_at, updated_at)
       VALUES ('T', 'desarrollo', 1, $1, $2, $3, now(), now()) RETURNING id`, [project, requirement, user]);
    const taskComment = await one(
      'INSERT INTO objective_activity (objective_id, changed_by, created_at, updated_at) VALUES ($1, $2, now(), now()) RETURNING id',
      [task, user]);
    for (const [type, entity] of [['requirement', requirement], ['requirement_comment', reqComment], ['objective_comment', taskComment]] as const) {
      const file = await one(
        `INSERT INTO files (file_name, file_size, mime_type, storage_key, storage_bucket, storage_region, uploaded_by)
         VALUES ('f.txt', 1, 'text/plain', $1, 'b', 'r', $2) RETURNING id`, [`${name}-${type}`, user]);
      await query('INSERT INTO attachments (entity_type, entity_id, file_id) VALUES ($1, $2, $3)', [type, entity, file]);
    }
    await query('INSERT INTO people_requirements (requirement_id, person_id) VALUES ($1, $2)', [requirement, personId]);
    await query('INSERT INTO requirement_subscriptors (requirement_id, user_id) VALUES ($1, $2)', [requirement, user]);
    await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [user, project]);
    await query(
      `INSERT INTO worked_times (person_id, project_id, requirement_id, minutes, date, created_at, updated_at)
       VALUES ($1, $2, $3, 60, now(), now(), now())`, [personId, project, requirement]);
    await query(
      `INSERT INTO week_assigned_times (person_id, project_id, minutes, internal, date_from, date_to, created_at, updated_at)
       VALUES ($1, $2, 60, false, '2026-11-30', '2026-12-04', now(), now())`, [personId, project]);
    await query(
      `INSERT INTO notification_outbox (type, recipient_user_id, recipient_email, payload)
       VALUES ('requirement.created', $1, 'x@t.local', $2::jsonb)`, [user, JSON.stringify({ entity: { id: requirement, type: 'requirement', projectId: project } })]);
    await query(
      `INSERT INTO project_status_updates (project_id, status, comment, update_date, created_at, updated_at)
       VALUES ($1, 'ok', 'c', now(), now(), now())`, [project]);
    return project;
  }

  it('[704-AC-02] removes a project with everything that hangs from it, and the client, person and user given; leaves the rest', async () => {
    const keptPerson = await one(
      'INSERT INTO people (first_name, last_name, init_date, created_at, updated_at) VALUES (\'Queda\', \'P\', now(), now(), now()) RETURNING id');
    kept = await projectWithEverything('Otro proyecto', keptPerson);

    const person = await one(
      'INSERT INTO people (first_name, last_name, init_date, created_at, updated_at) VALUES (\'Limpia\', $1, now(), now(), now()) RETURNING id', [marker]);
    await query(
      'INSERT INTO unworked_times (person_id, date, minutes, reason, created_at, updated_at) VALUES ($1, now(), 60, \'otro\', now(), now())', [person]);
    await projectWithEverything(`Proyecto ${marker}`, person);
    await query('INSERT INTO clients (name) VALUES ($1)', [`Cliente ${marker}`]);
    const other = 'sub-cleanup-704-other';
    await query('INSERT INTO users (id, name, username, email) VALUES ($1, \'Otro\', \'otro704\', \'o704@t.local\')', [other]);

    const projectIds = await projectsNamed(query, marker);
    projectIds.should.have.length(1);
    await removeE2eData(query, { projectIds, clientIds: await clientsNamed(query, marker), personIds: [person], userIds: [other] });

    (await projectsNamed(query, marker)).should.deepEqual([]);
    (await clientsNamed(query, marker)).should.deepEqual([]);
    (await count('SELECT count(*) FROM people WHERE id = $1', [person])).should.equal(0);
    (await count('SELECT count(*) FROM users WHERE id = $1', [other])).should.equal(0);
    (await count('SELECT count(*) FROM files WHERE storage_key LIKE $1', [`Proyecto ${marker}-%`])).should.equal(0);
    (await count('SELECT count(*) FROM notification_outbox WHERE payload->\'entity\'->>\'projectId\' = ANY($1::text[])', [projectIds.map(String)])).should.equal(0);

    // The other project keeps all its rows.
    (await count('SELECT count(*) FROM requirements WHERE project_id = $1', [kept])).should.equal(1);
    (await count('SELECT count(*) FROM objectives WHERE project_id = $1', [kept])).should.equal(1);
    (await count('SELECT count(*) FROM files WHERE storage_key LIKE \'Otro proyecto-%\'', [])).should.equal(3);
    (await count('SELECT count(*) FROM attachments a JOIN files f ON f.id = a.file_id WHERE f.storage_key LIKE $1', ['Otro proyecto-%'])).should.equal(3);

    await removeE2eData(query, { projectIds: [kept], personIds: [keptPerson] });
    (await count('SELECT count(*) FROM projects WHERE id = $1', [kept])).should.equal(0);
  });
});
