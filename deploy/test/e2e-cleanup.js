'use strict';

/**
 * Removes what an end-to-end suite created in the database of `make up` (#704).
 *
 * The product never deletes projects, clients or people, so every suite that creates them has to
 * remove them itself, or the local stack keeps growing: «Asignación de Tiempo» lists every active
 * and in-analysis project, and with a few thousand left behind the screen and its tests slow down.
 *
 * Shared by the four suites (services/web/e2e, services/opus-web/e2e, services/api/e2e,
 * services/core/e2e). It is plain CommonJS with no imports, so each suite passes its own `query`
 * (with its own `pg`) and no service has to resolve a module from outside its folder.
 *
 * `query(sql, params)` runs one statement and resolves to its rows.
 *
 * What it removes, in the order the foreign keys need:
 * - for each project: its requirements (with their activity, comments, subscribers, people,
 *   pending notifications), the tasks linked to it or to its requirements (with their activity),
 *   the attachments of all of them and of their comments (and the files only those attachments
 *   used), its status updates, then the project; its links, permissions, allocations and worked
 *   times go with it (ON DELETE CASCADE);
 * - the clients, people (with their absences) and users given, and the files given.
 * Objects in the storage bucket are not removed: they are not rows of the product and the bucket
 * of the local stack is disposable.
 *
 * @param {(sql: string, params?: unknown[]) => Promise<any[]>} query
 * @param {{ projectIds?: number[], clientIds?: number[], personIds?: number[], userIds?: string[], fileIds?: number[] }} data
 */
async function removeE2eData(query, data) {
  const projectIds = (data.projectIds || []).filter(Boolean);
  const clientIds = (data.clientIds || []).filter(Boolean);
  const personIds = (data.personIds || []).filter(Boolean);
  const userIds = (data.userIds || []).filter(Boolean);
  const fileIds = (data.fileIds || []).filter(Boolean);

  if (projectIds.length > 0) {
    const requirementIds = (
      await query('SELECT id FROM requirements WHERE project_id = ANY($1::int[])', [projectIds])
    ).map((row) => row.id);
    const objectiveIds = (
      await query(
        `SELECT id FROM objectives WHERE project_id = ANY($1::int[]) OR requirement_id = ANY($2::int[])
         UNION SELECT objective_id FROM projects_objectives WHERE project_id = ANY($1::int[])`,
        [projectIds, requirementIds]
      )
    ).map((row) => row.id);
    const requirementCommentIds = (
      await query('SELECT id FROM requirement_activity WHERE requirement_id = ANY($1::int[])', [requirementIds])
    ).map((row) => row.id);
    const objectiveCommentIds = (
      await query('SELECT id FROM objective_activity WHERE objective_id = ANY($1::int[])', [objectiveIds])
    ).map((row) => row.id);

    const attachments = await query(
      `DELETE FROM attachments
        WHERE (entity_type IN ('project') AND entity_id = ANY($1::int[]))
           OR (entity_type IN ('requirement', 'requirement_draft') AND entity_id = ANY($2::int[]))
           OR (entity_type IN ('objective', 'objective_draft') AND entity_id = ANY($3::int[]))
           OR (entity_type IN ('requirement_comment', 'requirement_comment_draft') AND entity_id = ANY($4::int[]))
           OR (entity_type IN ('objective_comment', 'objective_comment_draft', 'comment', 'comment_draft')
               AND entity_id = ANY($5::int[]))
        RETURNING file_id`,
      [projectIds, requirementIds, objectiveIds, requirementCommentIds, objectiveCommentIds]
    );
    fileIds.push(...attachments.map((row) => row.file_id));

    await query(
      "DELETE FROM notification_outbox WHERE payload->'entity'->>'projectId' = ANY($1::text[])",
      [projectIds.map(String)]
    );
    await query('DELETE FROM objective_activity WHERE objective_id = ANY($1::int[])', [objectiveIds]);
    await query('DELETE FROM objectives WHERE id = ANY($1::int[])', [objectiveIds]);
    await query('DELETE FROM people_requirements WHERE requirement_id = ANY($1::int[])', [requirementIds]);
    await query('DELETE FROM requirements WHERE id = ANY($1::int[])', [requirementIds]);
    await query('DELETE FROM project_status_updates WHERE project_id = ANY($1::int[])', [projectIds]);
    await query('DELETE FROM projects WHERE id = ANY($1::int[])', [projectIds]);
  }

  if (fileIds.length > 0) {
    // A file still attached somewhere else (it should not be) is kept rather than failing.
    await query(
      `DELETE FROM files f WHERE f.id = ANY($1::int[])
         AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.file_id = f.id)`,
      [fileIds]
    );
  }
  if (clientIds.length > 0) {
    await query('DELETE FROM clients WHERE id = ANY($1::int[])', [clientIds]);
  }
  if (personIds.length > 0) {
    await query('DELETE FROM unworked_times WHERE person_id = ANY($1::int[])', [personIds]);
    await query('DELETE FROM people_requirements WHERE person_id = ANY($1::int[])', [personIds]);
    await query('DELETE FROM people WHERE id = ANY($1::int[])', [personIds]);
  }
  if (userIds.length > 0) {
    await query('DELETE FROM notification_outbox WHERE recipient_user_id = ANY($1::text[])', [userIds]);
    await query('DELETE FROM requirement_subscriptors WHERE user_id = ANY($1::text[])', [userIds]);
    await query('DELETE FROM users WHERE id = ANY($1::text[])', [userIds]);
  }
}

/** Ids of the projects whose name contains `marker` (each suite names what it creates with its run). */
async function projectsNamed(query, marker) {
  return (await query("SELECT id FROM projects WHERE strpos(name, $1) > 0", [marker])).map((row) => row.id);
}

/** Ids of the clients whose name contains `marker`. */
async function clientsNamed(query, marker) {
  return (await query("SELECT id FROM clients WHERE strpos(name, $1) > 0", [marker])).map((row) => row.id);
}

module.exports = { removeE2eData, projectsNamed, clientsNamed };
