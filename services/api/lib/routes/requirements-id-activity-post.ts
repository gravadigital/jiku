import { Request, Response, Router } from 'express';
import joi from 'joi';
import { RequirementActivity } from '@jiku/models';
import validateBodyFields from '../utils/validate-body-fields';
import validateRequirement from '../utils/middlewares/validate-requirement';
import { sendCommand } from '../utils/bus/send-command';
import hasAnyRole from '../utils/middlewares/has-any-role';
import { fileIdsSchema } from '../utils/file-ids';

const router: Router = Router();

const activitySchema = joi.object({
  comment: joi.string().required(),
  visibilityLevel: joi.string().valid('public', 'internal').default('internal'),
  // Ids of uploaded `files` (not `attachments`); core links them and applies the maximum of
  // new files per operation (ARC-08, REQ-E10). Here only the input bound.
  fileIds: fileIdsSchema.optional(),
});

/**
 * La escritura la hace core.
 *
 * No notifica: las notificaciones están fuera del alcance.
 */
async function addActivity(req: Request, res: Response) {
  const data = await sendCommand<{ id: number }>(
    res,
    `requirements.${req.requirement.id}.comment`,
    {
      author: req.user.id,
      comment: req.body.comment,
      ...(req.body.visibilityLevel ? { visibilityLevel: req.body.visibilityLevel } : {}),
      ...(req.body.fileIds !== undefined ? { fileIds: req.body.fileIds } : {}),
    }
  );
  if (!data) {
    return;
  }

  const activity = await RequirementActivity.findByPk(data.id);
  return res.status(201).json(activity);
}

router.post('/requirements/:reqid/comments', hasAnyRole(['user', 'admin']),
  validateBodyFields(activitySchema),
  validateRequirement,
  addActivity
);

export default router;
