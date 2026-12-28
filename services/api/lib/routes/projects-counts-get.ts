import { Request, Response, Router } from 'express';
import joi from 'joi';
import { fn, col } from 'sequelize';
import { Project } from '@jiku/models';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateQueryParams from '../utils/validate-query-params';
import { countsOf } from '../utils/listing';
import { buildProjectsWhere, filtersSchema, PROJECT_STATES, PROJECT_TYPES, type ProjectGroup } from './projects-get';

const router: Router = Router();

function countBy(req: Request, group: ProjectGroup) {
  return Project.findAll({
    attributes: [[col(group), 'value'], [fn('COUNT', col('id')), 'n']],
    where: buildProjectsWhere(req.query, req.decodedToken?.sub, group),
    group: [group],
    raw: true,
  });
}

/**
 * The counts of the projects list (PRY-18, #786): with the same filters as the list, how many
 * projects each state and each type would give; each group is counted with the other filters and
 * the search, never with its own.
 */
async function getProjectsCounts(req: Request, res: Response) {
  try {
    const [state, type] = await Promise.all([countBy(req, 'status'), countBy(req, 'type')]);
    return res.status(200).json({ state: countsOf(state, PROJECT_STATES), type: countsOf(type, PROJECT_TYPES) });
  } catch (error: any) {
    logger.error(`GET /api/projects/counts error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

router.get('/projects/counts',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(joi.object(filtersSchema)),
  getProjectsCounts
);

export default router;
