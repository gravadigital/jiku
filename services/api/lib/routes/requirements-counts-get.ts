import { Request, Response, Router } from 'express';
import joi from 'joi';
import { fn, col } from 'sequelize';
import { Requirement } from '@jiku/models';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateQueryParams from '../utils/validate-query-params';
import { countsOf } from '../utils/listing';
import {
  buildWhere,
  filtersSchema,
  REQUIREMENT_PRIORITIES,
  REQUIREMENT_STATES,
  REQUIREMENT_TYPE_OPTIONS,
  type RequirementGroup,
} from './requirements-get';

const router: Router = Router();

function countBy(query: any, group: RequirementGroup) {
  return Requirement.findAll({
    attributes: [[col(group), 'value'], [fn('COUNT', col('id')), 'n']],
    where: buildWhere(query, group),
    group: [group],
    raw: true,
  });
}

/**
 * The counts of the requirements list (REQ-42, #786): with the same filters as the list, how many
 * requirements each state, type (`sin_tipo` included) and priority would give; each group is
 * counted with the other filters and the search, never with its own.
 */
async function getRequirementsCounts(req: Request, res: Response) {
  try {
    const [state, type, priority] = await Promise.all([
      countBy(req.query, 'state'),
      countBy(req.query, 'type'),
      countBy(req.query, 'priority'),
    ]);
    return res.status(200).json({
      state: countsOf(state, REQUIREMENT_STATES),
      type: countsOf(type, REQUIREMENT_TYPE_OPTIONS, (value) => value ?? 'sin_tipo'),
      priority: countsOf(priority, REQUIREMENT_PRIORITIES),
    });
  } catch (error: any) {
    logger.error(`[GET /requirements/counts] error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

router.get('/requirements/counts',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(joi.object(filtersSchema)),
  getRequirementsCounts
);

export default router;
