import { Request, Response, Router } from 'express';
const router: Router = Router();
import { Client, Project, User } from '@jiku/models';
import logger from '../logger';
import validateQueryParams from '../utils/validate-query-params';
import joi from 'joi';
import parseGetParams from '../utils/parse-query-params';
import { Op, literal } from 'sequelize';
import { csv, joiCsvOf, joiSearch, whereOf } from '../utils/listing';
import hasAnyRole from '../utils/middlewares/has-any-role';

export const PROJECT_STATES = ['analisis', 'activo', 'inactivo', 'finalizado', 'cancelado'];
export const PROJECT_TYPES = ['interno', 'comercial', 'investigacion', 'propuesta'];

/** The filters of the list, shared with its counts (PRY-03, PRY-18). */
export const filtersSchema = {
  search: joiSearch(),
  // One or several, separated by comma; a member outside the list is a 400 (PRY-E7, #786).
  type: joiCsvOf('type', PROJECT_TYPES),
  state: joiCsvOf('state', PROJECT_STATES),
  clientId: joi.number().integer(),
  // Only the projects the caller's Persona takes part in (PRY-19, #786).
  mine: joi.boolean(),
};

/** The panel groups whose filter a count leaves out (PRY-18). */
export type ProjectGroup = 'status' | 'type';

// One builder for the list, its count and its counts per option: a filter added to one and not to
// the others would make them disagree. `without` leaves out one panel group (PRY-18).
export function buildProjectsWhere(query: any, sub: string | undefined, without?: ProjectGroup) {
  const conditions: any[] = [];
  const types = csv(query.type);
  if (types.length && without !== 'type') conditions.push({ type: { [Op.in]: types } });
  const states = csv(query.state);
  if (states.length && without !== 'status') conditions.push({ status: { [Op.in]: states } });
  if (query.clientId !== undefined) conditions.push({ clientId: Number(query.clientId) });
  const search = query.search === undefined || query.search === null ? '' : String(query.search).trim();
  if (search) {
    // The text in the name or the description, ignoring case (PRY-03).
    const like = '%' + search + '%';
    conditions.push({ [Op.or]: [{ name: { [Op.iLike]: like } }, { description: { [Op.iLike]: like } }] });
  }
  if (String(query.mine) === 'true') {
    // Without a verified identity there is no Persona: nothing is the caller's (PER-05).
    conditions.push(
      sub
        ? literal(
          `"Project"."id" IN (SELECT pp.project_id FROM projects_persons pp JOIN people pe ON pe.id = pp.person_id WHERE pe.user_id = ${Project.sequelize!.escape(sub)})`
        )
        : literal('FALSE')
    );
  }
  return whereOf(conditions);
}

function getAllProjects(req: Request, res: Response) {
  const { sort, limit, page } = req.parsedParams || {};
  const offset = (page - 1) * limit;
  const where = buildProjectsWhere(req.query, req.decodedToken?.sub);

  // `count=true` answers only how many projects meet the filters (PRY-03, #786).
  if (String(req.query.count) === 'true') {
    return Project.count({ where })
      .then((count) => res.status(200).json(count))
      .catch((error) => {
        logger.error(`GET /api/projects count error: ${error.message}`);
        return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
      });
  }

  return Project.findAll({
    // At equal value, the most recent first, as in the tasks list. The start date and the estimated
    // close are calendar days (#798), which several projects share: without a tie-break the pages
    // could repeat a project and skip another.
    order: [...sort, ['createdAt', 'DESC'], ['id', 'DESC']],
    limit: limit,
    offset: offset,
    where,
    include: [
      { model: User, as: 'creator', attributes: ['id', 'name', 'email'] },
      // Solo id y name (S-100): es lo que la web usa para relacionar Cliente y Proyecto. El
      // listado no debe traer la fila completa del cliente; el detalle (projects-id-get) sí.
      { model: Client, as: 'client', attributes: ['id', 'name'] },
    ],
  })
    .then((projects) => {
      const projectsWithEmptyStrings = projects.map((project) => {
        const projectData = project.toJSON();
        if (projectData.keyValuePairs) {
          Object.entries(projectData.keyValuePairs).forEach(([key, value]) => {
            if (value === null) {
              projectData.keyValuePairs[key] = '';
            }
          });
        }
        return projectData;
      });

      return res.status(200).json(projectsWithEmptyStrings);
    })
    .catch((error) => {
      logger.error(`GET /api/projects getAllProjects error: ${error.message}`);
      return res.status(500).json({
        code: 'internal_error',
        message: 'Internal error'
      });
    });
}

/**
 * @name Get projects
 * @description Get all projects, including creator and client
 * @route {GET} /api/projects
 * @queryparam (optional) {string} [sort] Sorting criteria
 * @queryparam (optional) {number} [limit] Limit of projects to retrieve
 * @queryparam (optional) {string} [search] Search term for projects name
 * @queryparam (optional) {string} [state] Filter by project state (allow multiple states separated by comma)
 * @queryparam (optional) {number} [page] Page number for pagination
 * @response {200} OK
 * @responsebody {array<object>} [projects] get all projects
 * @responsebody {string} [projects[].id] project identifier
 * @responsebody {string} [projects[].name] project name
 * @responsebody {string} [projects[].code] project code
 * @responsebody {string} [projects[].status] project status
 * @responsebody {string} [projects[].type] project type
 * @responsebody {string} [projects[].description] project description
 * @responsebody {object} [projects[].creator] Creator of the project details
 * @responsebody {object|null} [projects[].client] Client of the project (id, name), null without client
 * @response {500} Error search projects
 * @responsebody {string} [code] internal_error
 * @responsebody {string} [message] Internal error
 */

router
  .get('/projects',
    hasAnyRole(['user', 'admin']),
    validateQueryParams(
      joi.object({
        ...filtersSchema,
        sort: joi.string(),
        page: joi.number().default(1).min(1),
        limit: joi.number().default(200).min(1).max(50),
        count: joi.boolean(),
      })
    ),
    parseGetParams({ maxLimit: 50 }),
    getAllProjects);

export default router;
