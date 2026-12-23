import { NextFunction, Request, Response, Router } from 'express';
import { Person, Project, Requirement, RequirementPriority, RequirementState, RequirementType } from '@jiku/models';
import { csv, joiCsvOf, joiSearch, searchCondition, whereOf } from '../utils/listing';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateQueryParams from '../utils/validate-query-params';
import joi from 'joi';
import { Op, literal } from 'sequelize';

const router: Router = Router();

// Los campos calculados que el listado sabe agregar bajo demanda. Es una LISTA, no un booleano,
// aunque hoy tenga un solo miembro: es el mismo mecanismo (`include`, deny-by-default, un nombre
// no declarado es `invalid_fields`) que el contrato de consultas del bus en `core-queries.yaml`.
// Alinear los dos nombres deja preparada una futura migracion de esta ruta al plano de consultas
// como traduccion, no como rediseño.
const INCLUDABLE_FIELDS = ['totalMinutes'];

// Every CSV member has to belong to its enum: one invalid member is a 400 (REQ-E22), not a
// silent partial filter. `sin_tipo` is the requirements without a type (REQ-22, #786).
export const REQUIREMENT_TYPE_OPTIONS = [...Object.values(RequirementType), 'sin_tipo'] as string[];
export const REQUIREMENT_STATES = Object.values(RequirementState) as string[];
export const REQUIREMENT_PRIORITIES = Object.values(RequirementPriority) as string[];
export const REQUIREMENT_SORTS = ['recent', 'oldest', 'project', 'state', 'priority'];

export const filtersSchema = {
  projectId: joi.number().integer().optional(),
  // The requirements of that client's projects (REQ-22, #134); not an integer is REQ-E21.
  clientId: joi.number().integer().optional(),
  state: joiCsvOf('state', REQUIREMENT_STATES).optional(),
  type: joiCsvOf('type', REQUIREMENT_TYPE_OPTIONS).optional(),
  priority: joiCsvOf('priority', REQUIREMENT_PRIORITIES).optional(),
  // The requirements where that person is responsible (REQ-22, #786); not an integer is REQ-E22.
  personId: joi.number().integer().optional(),
  createdBy: joi.string().optional(),
  estimatedFinishDate: joi.date().optional(),
  // `key:value`, split at the first ':' only: the value may itself contain ':' (REQ-22). Without a
  // ':' or with an empty key there is nothing to compare against, so it is a malformed filter (REQ-E19).
  tag: joi
    .string()
    .pattern(/^[^:]+:/, 'key:value')
    .messages({ 'string.pattern.name': '"tag" must have the format key:value, with a non-empty key' })
    .optional(),
  search: joiSearch().optional(),
};

const querySchema = joi.object({
  ...filtersSchema,
  page: joi.number().integer().min(1).default(1),
  limit: joi.number().integer().min(1).max(100).default(20),
  sort: joi.string().valid(...REQUIREMENT_SORTS).optional(),
  count: joi.boolean().optional(),
  include: joi
    .string()
    .custom((value, helpers) => {
      const members = String(value).split(',').map((s) => s.trim());
      const isValid = members.every((member) => INCLUDABLE_FIELDS.includes(member));
      if (!isValid) return helpers.error('any.only');
      return value;
    }, 'CSV of includable fields')
    .messages({ 'any.only': `"include" must be one of [${INCLUDABLE_FIELDS.join(', ')}]` })
    .optional(),
});

// `include` llega como string: Express 5 no coerciona req.query y validateQueryParams solo usa
// el `error` de Joi, no el value coercido. Se parsea a mano, igual que `count`.
function wantsTotalMinutes(query: any) {
  if (!query.include) return false;
  return String(query.include).split(',').map((s) => s.trim()).includes('totalMinutes');
}

/** The panel groups whose filter a count leaves out (REQ-42). */
export type RequirementGroup = 'state' | 'type' | 'priority';

// Un solo constructor del `where` para listado, conteo y conteos por opcion: si cada uno armara el
// suyo, un filtro nuevo agregado a uno y no al otro los haria divergir sin que ningun test lo note.
// `without` leaves out one panel group: its counts are calculated with the other filters (REQ-42).
export function buildWhere(query: any, without?: RequirementGroup) {
  const { projectId, clientId, personId, createdBy, estimatedFinishDate, tag, search } = query;

  const conditions: any[] = [];
  if (projectId) conditions.push({ projectId: Number(projectId) });
  if (clientId !== undefined) {
    // The client hangs from the project: a subquery over `projects`, the same for the list and the
    // count. The schema already guarantees an integer, so `Number()` is safe to inline.
    conditions.push(
      literal(`"Requirement"."project_id" IN (SELECT id FROM projects WHERE client_id = ${Number(clientId)})`)
    );
  }
  if (personId !== undefined) {
    // A subquery, not a join: each row keeps all its responsible people (REQ-22).
    conditions.push(
      literal(
        `"Requirement"."id" IN (SELECT requirement_id FROM people_requirements WHERE person_id = ${Number(personId)})`
      )
    );
  }
  const states = csv(query.state);
  if (states.length && without !== 'state') conditions.push({ state: { [Op.in]: states } });
  const types = csv(query.type);
  if (types.length && without !== 'type') {
    const named = types.filter((type) => type !== 'sin_tipo');
    const or: any[] = [];
    if (named.length) or.push({ type: { [Op.in]: named } });
    if (types.includes('sin_tipo')) or.push({ type: { [Op.is]: null } });
    conditions.push(or.length === 1 ? or[0] : { [Op.or]: or });
  }
  const priorities = csv(query.priority);
  if (priorities.length && without !== 'priority') conditions.push({ priority: { [Op.in]: priorities } });
  if (createdBy) conditions.push({ createdBy });
  if (estimatedFinishDate) conditions.push({ estimatedFinishDate });
  const bySearch = searchCondition(search, (like) => [{ title: { [Op.iLike]: like } }]);
  if (bySearch) conditions.push(bySearch);
  if (tag) {
    // `key:value` split at the FIRST ':' (REQ-22): the value keeps any further ':' (`url:http://x`).
    // The schema already guarantees a ':' and a non-empty key (REQ-E19).
    const raw = String(tag);
    const separator = raw.indexOf(':');
    const key = raw.slice(0, separator);
    const value = raw.slice(separator + 1);
    // The pair is handed to Sequelize as a value, never pasted into the SQL text (#632): it
    // serializes it to JSON and escapes it as one literal (with standard_conforming_strings=on,
    // which Sequelize enforces), so jsonb containment compares it as literal text.
    // Not a `bind` parameter on purpose: with `bind`, Sequelize v6 rewrites every `$word` of the
    // whole statement, including inside the inlined `search` literal, which would turn
    // `search=$x` into a 500.
    // jsonb cannot hold U+0000, so no stored tag has one: such a filter matches nothing, instead of
    // making the database reject the literal with a 500.
    conditions.push(
      raw.includes('\u0000') ? literal('FALSE') : { tags: { [Op.contains]: [{ key, value }] } }
    );
  }

  return whereOf(conditions);
}

// The named orders of the list (REQ-22, #786); at equal value, the most recent first.
const STATE_RANK = `CASE "Requirement"."state" ${REQUIREMENT_STATES.map((state, index) => `WHEN '${state}' THEN ${index}`).join(' ')} END`;
const PRIORITY_RANK = 'CASE "Requirement"."priority" WHEN \'urgente\' THEN 0 WHEN \'alta\' THEN 1 WHEN \'media\' THEN 2 WHEN \'baja\' THEN 3 ELSE 4 END';
const MOST_RECENT: any[] = [['createdAt', 'DESC'], ['id', 'DESC']];

const PROJECT_SORT_ATTRIBUTE: any = [
  literal('(SELECT name FROM projects WHERE projects.id = "Requirement"."project_id")'),
  'sortProjectName',
];

function orderOf(sort: unknown): any[] {
  switch (sort) {
  case 'oldest':
    return [['createdAt', 'ASC'], ['id', 'ASC']];
  case 'project':
    // By the `sortProjectName` attribute (PROJECT_SORT_ATTRIBUTE): with the responsible people
    // joined, Sequelize pages in a subquery and sorts again outside it, where the columns go by
    // their attribute names; an alias reads the same in both.
    return [[literal('"sortProjectName"'), 'ASC'], ...MOST_RECENT];
  case 'state':
    return [[literal(STATE_RANK), 'ASC'], ...MOST_RECENT];
  case 'priority':
    return [[literal(PRIORITY_RANK), 'ASC'], ...MOST_RECENT];
  default:
    return MOST_RECENT;
  }
}

function getRequirementsCount(req: Request, res: Response, next: NextFunction) {
  // `count` llega como string: Express 5 no coerciona req.query, y validateQueryParams descarta
  // el value que Joi devuelve ya coercido (solo usa `error`). Por eso se compara contra 'true' en
  // vez de evaluar la verdad del valor: el string 'false' es truthy y devolveria el conteo a quien
  // pidio el listado.
  if (String(req.query.count) !== 'true') {
    return next();
  }

  // Sin `include`: ningun filtro depende de las relaciones -`project` y `responsiblePeople` se
  // incluyen solo para armar el cuerpo del listado-, asi que no hay filas duplicadas que obliguen
  // al `distinct` que si necesita el conteo de objectives.
  // `include` no se mira aca a proposito: el conteo devuelve un entero y no hay donde poner el
  // campo, asi que arrastrar las subconsultas a un COUNT seria pagarlas para nada (CA-4 de S-044).
  return Requirement.count({ where: buildWhere(req.query) })
    .then((count) => {
      return res.status(200).json(count);
    })
    .catch((error) => {
      logger.error(`[GET /requirements] getRequirementsCount error: ${error.message}`);
      return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
    });
}

function getRequirements(req: Request, res: Response) {
  const { page = 1, limit = 20 } = req.query as any;
  const offset = (Number(page) - 1) * Number(limit);

  const where = buildWhere(req.query);
  const withTotalMinutes = wantsTotalMinutes(req.query);

  const options: any = {
    where,
    include: [
      { model: Project, as: 'project', attributes: ['id', 'name'] },
      {
        model: Person,
        as: 'responsiblePeople',
        attributes: ['id', 'firstName', 'lastName'],
        through: { attributes: ['isLeader'] },
      },
    ],
    limit: Number(limit),
    offset,
    order: orderOf(req.query.sort),
  };
  // Without a computed column the query keeps Sequelize's default attributes (S-044 TS-2).
  const sortAttributes = req.query.sort === 'project' ? [PROJECT_SORT_ATTRIBUTE] : [];
  if (sortAttributes.length > 0) options.attributes = { include: sortAttributes };

  // Las dos subconsultas correlacionadas SOLO si se pidieron: son 2 por fila de la pagina (200
  // con el tope de limit=100), y el caso por defecto no puede pagarlas. Mismo calculo que
  // `requirements-report-get.ts` y que `GET /requirements/:reqid/worked-hours`.
  if (withTotalMinutes) {
    options.attributes = {
      include: [
        ...sortAttributes,
        [literal(`(
          SELECT COALESCE(SUM(wt.minutes), 0)
          FROM worked_times wt
          WHERE wt.requirement_id = "Requirement"."id"
        )`), 'directMinutes'],
        [literal(`(
          SELECT COALESCE(SUM(wt.minutes), 0)
          FROM worked_times wt
          INNER JOIN objectives o ON o.id = wt.objective_id
          WHERE o.requirement_id = "Requirement"."id"
        )`), 'objectiveMinutes'],
      ],
    };
  }

  return Requirement.findAll(options)
    .then((requirements) => {
      const response = requirements.map((requirement) => {
        const json = requirement.toJSON() as any;
        delete json.sortProjectName;
        json.responsiblePeople = (json.responsiblePeople || []).map((person: any) => ({
          id: person.id,
          firstName: person.firstName,
          lastName: person.lastName,
          isLeader: person.PersonRequirement?.isLeader ?? null,
        }));
        if (withTotalMinutes) {
          // El SUM de PostgreSQL es bigint y `pg` lo entrega como string para no perder
          // precision: sin Number() en los dos lados, "120" + "60" daria "12060".
          json.totalMinutes = Number(json.directMinutes) + Number(json.objectiveMinutes);
          // Las dos mitades son detalle de implementacion, no contrato: no salen en la respuesta.
          delete json.directMinutes;
          delete json.objectiveMinutes;
        }
        return json;
      });
      return res.status(200).json(response);
    })
    .catch((error) => {
      logger.error(`[GET /requirements] error: ${error.message}`);
      return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
    });
}

router.get('/requirements',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(querySchema),
  getRequirementsCount,
  getRequirements
);

export default router;
