import { NextFunction, Request, Response, Router } from 'express';
import logger from '../logger';
import { Objective, Person, Project, WorkedTime } from '@jiku/models';
import parseGetParams from '../utils/parse-query-params';
import validateQueryParams from '../utils/validate-query-params';
import joi from 'joi';
import { Op, literal } from 'sequelize';
import { csv, joiCsvOf, joiSearch, searchCondition, whereOf } from '../utils/listing';
import { addDays, dayIn, teamTimeZone } from '../utils/team-time-zone';
import hasAnyRole from '../utils/middlewares/has-any-role';

const router: Router = Router();

export const TASK_STATES = ['backlog', 'activo', 'en_revision', 'finalizado', 'cancelado'];
export const TASK_AREAS = ['diseño', 'desarrollo', 'gestion', 'investigacion'];
export const TASK_FINISHES = ['vencida', 'proximos_7_dias', 'mas_adelante', 'sin_fecha'];

/** The filters of the list, shared with its counts (TAR-16, TAR-34). */
export const filtersSchema = {
  search: joiSearch(),
  state: joi.string(),
  // One or several, separated by comma; a member outside the list is a 400 (TAR-E17, #786).
  area: joiCsvOf('area', TASK_AREAS),
  finish: joiCsvOf('finish', TASK_FINISHES),
  personId: joi.number(),
  projectId: joi.number(),
  projectName: joiSearch().min(1),
  visibilityLevel: joi.string().valid('public', 'internal'),
};

/** The panel groups whose filter a count leaves out (TAR-34). */
export type TaskGroup = 'state' | 'area' | 'finish';

const ESTIMATED = '"Objective"."estimated_finish_date"';

/**
 * The finish of a task (TAR-16, #786) as of the team's current day (DEC-31): `vencida` before
 * today, `proximos_7_dias` from today to six days later, `mas_adelante` after, `sin_fecha` without
 * an estimated finish date. Days are `YYYY-MM-DD` built by the api, never request text.
 */
export function finishCase(today: string): string {
  const lastOfWeek = addDays(today, 6);
  return `(CASE WHEN ${ESTIMATED} IS NULL OR ${ESTIMATED} !~ '^\\d{4}-\\d{2}-\\d{2}' THEN 'sin_fecha'`
    + ` WHEN left(${ESTIMATED}, 10) < '${today}' THEN 'vencida'`
    + ` WHEN left(${ESTIMATED}, 10) <= '${lastOfWeek}' THEN 'proximos_7_dias'`
    + ' ELSE \'mas_adelante\' END)';
}

export function teamToday(): string {
  return dayIn(new Date(), teamTimeZone());
}

// One builder for the list, its count and its counts per option: a filter added to one and not to
// the others would make them disagree. `without` leaves out one panel group (TAR-34).
export function buildTasksWhere(query: any, today: string, without?: TaskGroup) {
  const conditions: any[] = [];
  const states = csv(query.state);
  if (states.length && without !== 'state') conditions.push({ state: { [Op.in]: states } });
  const areas = csv(query.area);
  if (areas.length && without !== 'area') conditions.push({ area: { [Op.in]: areas } });
  const finishes = csv(query.finish);
  if (finishes.length && without !== 'finish') {
    // The schema already restricts each member to TASK_FINISHES.
    conditions.push(literal(`${finishCase(today)} IN (${finishes.map((f) => `'${f}'`).join(', ')})`));
  }
  if (query.projectId) conditions.push({ projectId: Number(query.projectId) });
  const escape = (value: string) => Objective.sequelize!.escape(value);
  if (query.projectName) {
    conditions.push(
      literal(`"Objective"."project_id" IN (SELECT id FROM projects WHERE name ILIKE ${escape('%' + String(query.projectName) + '%')})`)
    );
  }
  if (query.personId !== undefined && query.personId !== '') {
    // A subquery, not a join: each task keeps all its responsible people (TAR-20, #786).
    conditions.push(
      literal(`"Objective"."id" IN (SELECT objective_id FROM people_objectives WHERE person_id = ${Number(query.personId)})`)
    );
  }
  // The text in the title or in the project's name (TAR-16, #786).
  const bySearch = searchCondition(query.search, (like) => [
    { title: { [Op.iLike]: like } },
    literal(`"Objective"."project_id" IN (SELECT id FROM projects WHERE name ILIKE ${escape(like)})`),
  ]);
  if (bySearch) conditions.push(bySearch);
  return whereOf(conditions);
}

const PROJECT_NAME = '(SELECT name FROM projects WHERE projects.id = "Objective"."project_id")';

/**
 * The order of the list (TAR-16): any field (`campo`, `-campo`), the project's name (A–Z) or the
 * estimated finish date (the closest first, without a date last); at equal value, the most recent first.
 */
// With the responsible people joined, Sequelize pages in a subquery and sorts again outside it,
// where the columns go by their attribute names: the computed keys are attributes (`sortKey`,
// `sortRank`), whose alias reads the same in both, and they never reach the response.
function orderOf(sort: [string, string][]): { order: any[]; attributes: any[] } {
  const [[field, direction]] = sort;
  const mostRecent: any[] = [['createdAt', 'DESC'], ['id', 'DESC']];
  if (field === 'projectName') {
    return {
      order: [[literal('"sortKey"'), direction], ...mostRecent],
      attributes: [[literal(PROJECT_NAME), 'sortKey']],
    };
  }
  if (field === 'estimatedFinishDate') {
    return {
      order: [[literal('"sortRank"'), 'ASC'], [literal('"sortKey"'), direction], ...mostRecent],
      attributes: [
        [literal(`(CASE WHEN ${ESTIMATED} ~ '^\\d{4}-\\d{2}-\\d{2}' THEN 0 ELSE 1 END)`), 'sortRank'],
        [literal(`left(${ESTIMATED}, 10)`), 'sortKey'],
      ],
    };
  }
  return { order: sort, attributes: [] };
}

function getAllObjectives(req: Request, res: Response, next: NextFunction) {
  const { sort, limit, page } = req.parsedParams || {};
  const offset = (page - 1) * limit;

  const sorting = orderOf(sort);
  return Objective.findAll({
    order: sorting.order,
    attributes: { include: sorting.attributes },
    limit: limit,
    offset: offset,
    where: buildTasksWhere(req.query, teamToday()),
    include: [
      { model: Project },
      {
        model: Person,
        through: {
          attributes: ['isLeader'],
        },
      },
      {
        model: WorkedTime,
        as: 'workedTime',
        required: false,
        include: [
          {
            model: Person,
            as: 'person',
            attributes: ['id', 'firstName', 'lastName'],
            required: false,
          },
        ],
      },
    ],
  })
    .then((objectives) => {
      res.locals.objectives = objectives;
      next();
    })
    .catch((error) => {
      logger.error(`GET /api/objectives getAllObjectives error: ${error.message}`);
      return res.status(500).json({
        code: 'internal_error',
        message: 'Internal error',
      });
    });
}

function getTotalMinutes(_req: Request, res: Response) {
  const objectives = res.locals.objectives;

  const objectivesWithTotalMinutes = objectives.map((objective: Objective) => {
    const workedMinutes = objective.workedTime.reduce((sum, workedTime) => sum + workedTime.minutes, 0);

    const workedTimeByPerson = objective.workedTime.reduce((acc: Record<number, any>, workedTime) => {
      const personId = workedTime.personId;
      if (!acc[personId]) {
        acc[personId] = {
          id: workedTime.id,
          minutes: 0,
          person: workedTime.person,
          personId: workedTime.personId,
          date: workedTime.date,
          createdAt: workedTime.createdAt,
        };
      }
      acc[personId].minutes += workedTime.minutes;
      return acc;
    }, {});

    const groupedWorkedTime = Object.values(workedTimeByPerson);

    const workedTimeArray = objective.workedTime.map((workedTime) => ({
      id: workedTime.id,
      minutes: workedTime.minutes,
      person: workedTime.person,
      personId: workedTime.personId,
      date: workedTime.date,
      createdAt: workedTime.createdAt,
    }));

    const { sortKey: _sortKey, sortRank: _sortRank, ...json } = objective.toJSON();
    void _sortKey;
    void _sortRank;
    return {
      ...json,
      workedMinutes,
      workedTime: groupedWorkedTime,
      workedTimeDetailed: workedTimeArray,
    };
  });

  res.status(200).json(objectivesWithTotalMinutes);
}

function getObjectivesCount(req: Request, res: Response, next: NextFunction) {
  if (!req.parsedParams.count) {
    return next();
  }

  return Objective.count({ where: buildTasksWhere(req.query, teamToday()) })
    .then((count) => {
      return res.status(200).json(count);
    })
    .catch((error) => {
      logger.error(`GET /api/objectives getObjectivesCount error: ${error.message}`);
      return res.status(500).json({
        code: 'internal_error',
        message: 'Internal error'
      });
    });
}

/**
 * @name Get objectives
 * @description Get all objectives with their relations
 * @route {GET} /api/objectives
 * @queryparam (optional) {string} [sort] Sorting criteria
 * @queryparam (optional) {number} [limit] Limit of objectives to retrieve
 * @queryparam (optional) {string} [search] Search term for objective title
 * @queryparam (optional) {string} [state] Filter by objective state (allow multiple states separated by comma)
 * @queryparam (optional) {string} [area] Filter by objective area
 * @queryparam (optional) {number} [personId] Filter by person identifier
 * @queryparam (optional) {number} [projectId] Filter by project identifier
 * @queryparam (optional) {string} [projectName] Filter by project name
 * @queryparam (optional) {number} [page] Page number for pagination
 * @queryparam (optional) {boolean} [count] If true, return the count of objectives
 * @response {200} OK
 * @responsebody {array<object>} [objectives] get all objectives
 * @responsebody {number} [objectives[].id] objective identifier
 * @responsebody {string} [objectives[].title] objective title
 * @responsebody {string} [objectives[].description] objective description
 * @responsebody {date} [objectives[].finishedAt] objective actual finish date
 * @responsebody {string} [objectives[].state] objective state
 * @responsebody {string} [objectives[].area] objective area
 * @responsebody {number} [objectives[].priority] objective priority
 * @responsebody {number} [objectives[].projectId] project identifier
 * @responsebody {date} [objectives[].createdAt] objective created date
 * @responsebody {date} [objectives[].updatedAt] objective updated date
 * @responsebody {object} [objectives[].project] Related project details
 * @responsebody {object} [objectives[].persons] Related responsible persons details
 * @responsebody {boolean} [objectives[].persons[].isLeader] indicates if the person is the leader
 * @responsebody {number} [objectives[].workedMinutes] objective worked minutes
 * @response {500} Error search objectives
 * @responsebody {string} [code] internal_error
 * @responsebody {string} [message] Internal error
 */
/**
 * @name Get amount of objectives
 * @description Return the amount of objectives with filters
 * @route {GET} /api/objectives
 * @queryparam {boolean} [count] TRUE
 * @queryparam (optional) {string} [sort] Sorting criteria
 * @queryparam (optional) {string} [search] Search term for objective title
 * @queryparam (optional) {string} [state] Filter by objective state (allow multiple states separated by comma)
 * @queryparam (optional) {string} [area] Filter by objective area
 * @queryparam (optional) {number} [personId] Filter by person identifier
 * @queryparam (optional) {number} [projectId] Filter by project identifier
 * @queryparam (optional) {string} [projectName] Filter by project name
 * @response {200} All objectives
 * @responsebody {number} [*] amount of objectives
 * @response {500} Error search objectives
 * @responsebody {string} [code] internal_error
 * @responsebody {string} [message] Internal error
 */


router
  .get('/objectives',
    hasAnyRole(['user', 'admin']),
    validateQueryParams(
      joi.object({
        ...filtersSchema,
        sort: joi.string(),
        page: joi.number().default(1).min(1),
        limit: joi.number().default(200).min(1).max(200),
        count: joi.boolean(),
      })
    ),
    parseGetParams({ maxLimit: 50 }),
    getObjectivesCount,
    getAllObjectives,
    getTotalMinutes
  );

export default router;

