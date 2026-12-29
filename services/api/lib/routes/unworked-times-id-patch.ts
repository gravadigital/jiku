import { Request, Response, NextFunction, Router } from 'express';
import joi from 'joi';
import logger from '../logger';
import validateBodyFields from '../utils/validate-body-fields';
import { startOfLastDays, teamTimeZone } from '../utils/team-time-zone';
import { sendCommand } from '../utils/bus/send-command';
import { UnworkedTime } from '@jiku/models';
import hasAnyRole from '../utils/middlewares/has-any-role';
import { noteSchema, unworkedTimeBody } from '../utils/time-records';

const router: Router = Router();

/** The shape of the input (AUS-E5): every key optional; `date` and `personId` are not editable (DEC-37). */
const bodySchema = joi.object({
  reason: joi.string().valid(
    'tramite', 'corte_servicios', 'vacaciones', 'dia_no_laborable',
    'personal', 'medico', 'estudio', 'enfermedad', 'otro'
  ),
  minutes: joi.number().integer().min(1),
  note: noteSchema,
});

/** The 404 of the path (AUS-E6), and the row the deadline needs: as `unworked-times-id-delete.ts`. */
function loadUnworkedTime(req: Request, res: Response, next: NextFunction) {
  return UnworkedTime.findByPk(Number(req.params.id))
    .then((unworkedTime) => {
      if (!unworkedTime) {
        return res.status(404).json({
          code: 'unworked_time_not_found',
          message: 'Registro de tiempo no trabajado no encontrado',
        });
      }
      req.data = unworkedTime;
      return next();
    })
    .catch((error) => {
      logger.error(`PATCH /api/unworked-times/:id loadUnworkedTime error: ${error.message}`);
      return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
    });
}

/**
 * AUS-06 / AUS-E7: the same deadline as the deletion —created on the team's current day or one of
 * the 10 previous days, in the team time zone—, with the text of the edit. It stays in the api for
 * the reasons `unworked-times-id-delete.ts` gives: it reads `created_at` and answers a code core
 * does not emit.
 */
function validateDeadline(req: Request, res: Response, next: NextFunction) {
  const unworkedTime = req.data as UnworkedTime;
  if (unworkedTime.createdAt < startOfLastDays(10, teamTimeZone())) {
    return res.status(400).json({
      code: 'deadline_exceeded',
      message: 'Solo se pueden editar registros creados en los últimos 10 días',
    });
  }
  return next();
}

const has = (body: object, key: string) => Object.prototype.hasOwnProperty.call(body, key);

/** Publishes `unworked-times.{id}.edit` (ownership and the shared cap are core's) and answers the absence. */
async function updateUnworkedTime(req: Request, res: Response) {
  const body = req.body ?? {};
  const data = await sendCommand<{ id: number }>(res, `unworked-times.${req.params.id}.edit`, {
    ...(has(body, 'reason') ? { reason: body.reason } : {}),
    ...(has(body, 'minutes') ? { minutes: body.minutes } : {}),
    ...(has(body, 'note') ? { note: body.note } : {}),
  });
  if (!data) {
    return;
  }

  const unworkedTime = await UnworkedTime.findByPk(data.id);
  return res.status(200).json(unworkedTimeBody(unworkedTime!));
}

/**
 * @name Update unworked time
 * @description Edit the reason, the minutes and the note of an absence (#789, AUS-11). The api
 *   enforces the deadline on created_at (AUS-06); ownership and the shared daily cap are core's.
 * @route {PATCH} /api/unworked-times/:id
 * @bodyparam {string} [reason] - Reason from enum
 * @bodyparam {number} [minutes] - Minutes (min: 1)
 * @bodyparam {string} [note] - Note, at most 500 characters after trimming; empty or null clears it
 * @response {200} OK - the absence
 * @response {400} Validation error, deadline exceeded (the api), or the daily cap (core)
 * @response {403} Access denied - without the role (the api), or another person's absence (core)
 * @response {404} Not found - the api's own check on the path entity
 * @response {500} Internal error
 * @response {503} Core unavailable
 * @response {504} Core timeout
 */
router.patch('/unworked-times/:id', hasAnyRole(['user', 'admin']),
  validateBodyFields(bodySchema),
  loadUnworkedTime,
  validateDeadline,
  updateUnworkedTime
);

export default router;
