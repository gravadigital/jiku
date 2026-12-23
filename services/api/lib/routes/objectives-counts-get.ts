import { Request, Response, Router } from 'express';
import joi from 'joi';
import { fn, col, literal } from 'sequelize';
import { Objective } from '@jiku/models';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateQueryParams from '../utils/validate-query-params';
import { countsOf } from '../utils/listing';
import {
  buildTasksWhere,
  filtersSchema,
  finishCase,
  TASK_AREAS,
  TASK_FINISHES,
  TASK_STATES,
  teamToday,
  type TaskGroup,
} from './objectives-get';

const router: Router = Router();

function countBy(query: any, group: TaskGroup, today: string) {
  const value = group === 'finish' ? literal(finishCase(today)) : col(group);
  return Objective.findAll({
    attributes: [[value, 'value'], [fn('COUNT', col('id')), 'n']],
    where: buildTasksWhere(query, today, group),
    group: [group === 'finish' ? literal(finishCase(today)) : group] as any,
    raw: true,
  });
}

/**
 * The counts of the tasks list (TAR-34, #786): with the same filters as the list, how many tasks
 * each state, area and finish would give (the finish as of the team's current day, DEC-31); each
 * group is counted with the other filters and the search, never with its own.
 */
async function getTasksCounts(req: Request, res: Response) {
  try {
    const today = teamToday();
    const [state, area, finish] = await Promise.all([
      countBy(req.query, 'state', today),
      countBy(req.query, 'area', today),
      countBy(req.query, 'finish', today),
    ]);
    return res.status(200).json({
      state: countsOf(state, TASK_STATES),
      area: countsOf(area, TASK_AREAS),
      finish: countsOf(finish, TASK_FINISHES),
    });
  } catch (error: any) {
    logger.error(`GET /api/objectives/counts error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

router.get('/objectives/counts',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(joi.object(filtersSchema)),
  getTasksCounts
);

export default router;
