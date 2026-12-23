import { Request, Response, Router } from 'express';
import joi from 'joi';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../models';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateQueryParams from '../utils/validate-query-params';

const router: Router = Router();

/** «resultados por grupo de la búsqueda global» (parameters.md, #787). */
export const RESULTS_PER_GROUP = 5;
/** One more than a group shows: whether the group has more (BSQ-08). */
const FETCH = RESULTS_PER_GROUP + 1;
const MAX_INT = 2_147_483_647;

// Short text of the input defaults: 2 to 200 characters after trimming (BSQ-E2).
const querySchema = joi.object({
  q: joi.string().trim().min(2).max(200).required(),
});

/** `%text%` for ILIKE, with the wildcards of the text taken literally. */
const containsPattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** The number a text names, with or without «#» in front (BSQ-04, BSQ-05); `null` otherwise. */
export function numberOf(text: string): number | null {
  const match = /^#?(\d+)$/.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 1 && value <= MAX_INT ? value : null;
}

const select = <T extends object>(sql: string, replacements: Record<string, unknown>) =>
  sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });

// Every text comparison of the global search ignores case and accents (DEC-51, BSQ-12).
const LIKE = (column: string) => `unaccent(${column}) ILIKE unaccent(:pattern)`;

interface ProjectRow { id: number; name: string | null; code: string | null; status: string | null; clientId: number | null; clientName: string | null }
interface WorkRow { id: number; title: string; state: string | null; projectId: number | null; projectName: string | null }
interface ClientRow { id: number; name: string; projectCount: string }

function searchProjects(text: string, pattern: string) {
  // BSQ-03, BSQ-06: the code equal to the text first, then the open ones, then the newest.
  return select<ProjectRow>(
    `SELECT p.id, p.name, p.code, p.status, c.id AS "clientId", c.name AS "clientName"
       FROM projects p LEFT JOIN clients c ON c.id = p.client_id
      WHERE ${LIKE('p.name')} OR ${LIKE('p.code')}
      ORDER BY (lower(p.code) = lower(:text)) IS TRUE DESC,
               (p.status IN ('activo', 'analisis')) IS TRUE DESC,
               p.created_at DESC, p.id DESC
      LIMIT ${FETCH}`,
    { text, pattern }
  );
}

function searchWork(table: 'requirements' | 'objectives', openStates: string, text: string, pattern: string) {
  // BSQ-04, BSQ-05, BSQ-06: the number equal to the text first, then the open ones, then the newest.
  const number = numberOf(text);
  return select<WorkRow>(
    `SELECT w.id, w.title, w.state, pr.id AS "projectId", pr.name AS "projectName"
       FROM ${table} w LEFT JOIN projects pr ON pr.id = w.project_id
      WHERE ${LIKE('w.title')} OR w.id = :number
      ORDER BY (w.id = :number) IS TRUE DESC,
               (w.state::text ${openStates}) IS TRUE DESC,
               w.created_at DESC, w.id DESC
      LIMIT ${FETCH}`,
    { pattern, number }
  );
}

function searchClients(text: string, pattern: string) {
  // BSQ-11: the name equal to the text first (ignoring case and accents, as the search), then A–Z.
  return select<ClientRow>(
    `SELECT c.id, c.name, (SELECT count(*) FROM projects p WHERE p.client_id = c.id) AS "projectCount"
       FROM clients c
      WHERE ${LIKE('c.name')}
      ORDER BY (lower(unaccent(c.name)) = lower(unaccent(:text))) DESC,
               lower(unaccent(c.name)), c.id
      LIMIT ${FETCH}`,
    { text, pattern }
  );
}

const group = <R, T>(rows: R[], map: (row: R) => T) => ({
  items: rows.slice(0, RESULTS_PER_GROUP).map(map),
  hasMore: rows.length > RESULTS_PER_GROUP,
});

/**
 * The global search of the manager (BSQ, #787): projects, requirements, tasks and actors whose
 * name, code, title or number match the text, without case or accents (DEC-51), in every state and
 * visibility, up to «resultados por grupo de la búsqueda global» per group with whether there are
 * more. Documents are not here: the manager asks the docs search in parallel (DEC-49, BSQ-10).
 */
async function search(req: Request, res: Response) {
  const text = String(req.query.q).trim();
  const pattern = containsPattern(text);
  try {
    const [projects, requirements, tasks, clients] = await Promise.all([
      searchProjects(text, pattern),
      searchWork('requirements', 'NOT IN (\'resuelto\', \'cancelado\')', text, pattern),
      searchWork('objectives', 'IN (\'backlog\', \'activo\', \'en_revision\')', text, pattern),
      searchClients(text, pattern),
    ]);
    const work = (row: WorkRow) => ({
      id: row.id,
      title: row.title,
      state: row.state,
      project: row.projectId === null ? null : { id: row.projectId, name: row.projectName },
    });
    return res.status(200).json({
      projects: group(projects, (row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        status: row.status,
        client: row.clientId === null ? null : { id: row.clientId, name: row.clientName },
      })),
      requirements: group(requirements, work),
      tasks: group(tasks, work),
      clients: group(clients, (row) => ({ id: row.id, name: row.name, projectCount: Number(row.projectCount) })),
    });
  } catch (error: any) {
    logger.error(`GET /api/search error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

/**
 * @name Global search
 * @description Búsqueda global del gestor (#787): proyectos, requisitos, tareas y actores.
 * @route {GET} /api/search
 * @response {200} OK
 * @response {400} Invalid fields
 * @response {403} Access denied
 */
router.get('/search', hasAnyRole(['user', 'admin']), validateQueryParams(querySchema), search);

export default router;
