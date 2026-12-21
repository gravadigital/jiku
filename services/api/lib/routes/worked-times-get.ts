import { Request, Response, Router } from 'express';
import joi from 'joi';
import validateQueryParams from '../utils/validate-query-params';
import hasAnyRole from '../utils/middlewares/has-any-role';
import logger from '../logger';
import { WorkedTime } from '@jiku/models';
import { WORKED_TIME_INCLUDE, workedTimeBody } from '../utils/time-records';

const router: Router = Router();

const querySchema = joi.object({
  date: joi.date().iso().required(),
  personId: joi.number().integer().required()
});

function getWorkedTimes(req: Request, res: Response) {
  const date = new Date(`${req.query.date}T00:00:00.000Z`);
  const personId = Number(req.query.personId);

  return WorkedTime.findAll({
    where: { personId, date },
    order: [['createdAt', 'DESC']],
    include: WORKED_TIME_INCLUDE,
  })
    .then((workedTimes) => {
      const response = workedTimes.map(workedTimeBody);
      return res.status(200).json(response);
    })
    .catch((error) => {
      logger.error(`GET /api/worked-times error: ${error.message}`);
      return res.status(500).json({
        code: 'internal_error',
        message: 'Internal error'
      });
    });
}

/**
 * @name Get worked times
 * @description Get worked time records for a person and date, each with its note (HOR-07)
 * @route {GET} /api/worked-times
 * @queryparam {string} date Date in YYYY-MM-DD format
 * @queryparam {number} personId Person ID
 * @response {200} OK
 * @response {400} Invalid fields
 * @response {403} Access denied
 * @response {500} Internal error
 */
router.get('/worked-times',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(querySchema),
  getWorkedTimes
);

export default router;
