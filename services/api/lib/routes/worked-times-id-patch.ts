import { Request, Response, NextFunction, Router } from 'express';
import joi from 'joi';
import logger from '../logger';
import validateBodyFields from '../utils/validate-body-fields';
import { WorkedTime } from '@jiku/models';
import { sendCommand } from '../utils/bus/send-command';
import hasAnyRole from '../utils/middlewares/has-any-role';
import { WORKED_TIME_INCLUDE, noteSchema, workedTimeBody } from '../utils/time-records';

const router: Router = Router();

/**
 * ONLY THE SHAPE OF THE INPUT (HOR-E10), as in `worked-times-post.ts`: every key is optional and an
 * unknown one —`date`, `personId`— is `invalid_fields`, because the day and the person are not
 * editable (DEC-37). The task/requirement exclusion is NOT here: its only definition is core's
 * `.oxor` (GAR-01), which answers the same `invalid_fields`.
 */
const bodySchema = joi.object({
  projectId: joi.number().integer(),
  objectiveId: joi.number().integer().allow(null),
  requirementId: joi.number().integer().allow(null),
  minutes: joi.number().integer().min(1),
  note: noteSchema,
});

/**
 * The 404 of the path (HOR-E11), the same as `worked-times-id-delete.ts`: core answers
 * `worked_time_not_found`, which the service map turns into 400.
 */
function loadWorkedTime(req: Request, res: Response, next: NextFunction) {
  return WorkedTime.findByPk(req.params.id as string)
    .then((workedTime) => {
      if (!workedTime) {
        return res.status(404).json({
          code: 'worked_time_not_found',
          message: 'Registro no encontrado'
        });
      }
      return next();
    })
    .catch((error) => {
      logger.error(`PATCH /api/worked-times/:id loadWorkedTime error: ${error.message}`);
      return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
    });
}

const has = (body: object, key: string) => Object.prototype.hasOwnProperty.call(body, key);

/**
 * Publishes `worked-times.{id}.edit` and answers the record as the creation does (HOR-22).
 *
 * Ownership, the window, the references and the daily cap are core's (flow `carga-de-horas`). The
 * api translates `objectiveId` → `taskId`, as the creation, and forwards only the keys the body
 * carries: an absent key is «unchanged», and `null` is meaningful (no task, no requirement, no note).
 */
async function updateWorkedTime(req: Request, res: Response) {
  const body = req.body ?? {};
  const data = await sendCommand<{ id: number }>(res, `worked-times.${req.params.id}.edit`, {
    ...(has(body, 'projectId') ? { projectId: body.projectId } : {}),
    ...(has(body, 'objectiveId') ? { taskId: body.objectiveId } : {}),
    ...(has(body, 'requirementId') ? { requirementId: body.requirementId } : {}),
    ...(has(body, 'minutes') ? { minutes: body.minutes } : {}),
    ...(has(body, 'note') ? { note: body.note } : {}),
  });
  if (!data) {
    return;
  }

  const workedTime = await WorkedTime.findByPk(data.id, { include: WORKED_TIME_INCLUDE });
  return res.status(200).json(workedTimeBody(workedTime!));
}

/**
 * @name Update worked time
 * @description Edit the destination, the minutes and the note of a worked time (#789, HOR-22). Any
 *   of projectId, objectiveId, requirementId replaces the destination as a whole. Ownership, the
 *   submission window, the references and the daily cap are enforced by core.
 * @route {PATCH} /api/worked-times/:id
 * @bodyparam {number} [projectId] - Project ID
 * @bodyparam {number} [objectiveId] - Task ID or null (mutually exclusive with requirementId — enforced by core)
 * @bodyparam {number} [requirementId] - Requirement ID or null (mutually exclusive with objectiveId — enforced by core)
 * @bodyparam {number} [minutes] - Minutes (min: 1)
 * @bodyparam {string} [note] - Note, at most 500 characters after trimming; empty or null clears it
 * @response {200} OK - the record, as the creation answers it
 * @response {400} Validation error (the api's schema), or a rejection of core (window, references, daily cap)
 * @response {403} Access denied - without the role (the api), or another person's record (core)
 * @response {404} Not found - the api's own check on the path entity
 * @response {500} Internal error
 * @response {503} Core unavailable
 * @response {504} Core timeout
 */
router.patch('/worked-times/:id', hasAnyRole(['user', 'admin']),
  validateBodyFields(bodySchema),
  loadWorkedTime,
  updateWorkedTime
);

export default router;
