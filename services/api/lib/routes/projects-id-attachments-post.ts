import { Request, Response, Router } from 'express';
import joi from 'joi';
import { Attachment } from '@jiku/models';
import logger from '../logger';
import hasAnyRole from '../utils/middlewares/has-any-role';
import validateBodyFields from '../utils/validate-body-fields';
import { actorId, sendCommand } from '../utils/bus/send-command';
import { FILE_INCLUDE, flattenAttachment } from './attachments-get';
import { fileIdsSchema } from '../utils/file-ids';

const router: Router = Router();

// Only the input bound here: core applies the maximum of files new to the project (ARC-08,
// REQ-E10), since only it knows which ones are already linked.
const bodySchema = joi.object({
  fileIds: fileIdsSchema.min(1).required(),
});

/**
 * Links files the requester uploaded to a project (ARC-35, #134). Authorizes and publishes; core
 * links, in one transaction, with the rules of linking to a requirement.
 *
 * Answers 201 with the links created, re-read with their file like `GET /api/attachments` does.
 */
async function linkProjectAttachments(req: Request, res: Response) {
  // The id becomes a subject token: anything but a positive integer cannot name a project, and
  // must never reach the subject (a `.` would add tokens to it).
  const raw = String(req.params.id);
  if (!/^[1-9][0-9]{0,9}$/.test(raw)) {
    return res.status(400).json({ code: 'project_not_found', message: 'Proyecto no encontrado' });
  }

  const data = await sendCommand<{ attachments: Array<{ id: number; fileId: number }> }>(
    res,
    `projects.${raw}.attachments.new`,
    { author: actorId(req), fileIds: req.body.fileIds }
  );
  if (!data) return;

  if (data.attachments.length === 0) {
    return res.status(201).json([]);
  }

  try {
    const attachments = await Attachment.scope('active').findAll({
      where: { id: data.attachments.map((attachment) => attachment.id) },
      include: FILE_INCLUDE,
      order: [['id', 'ASC']],
    });
    return res.status(201).json(attachments.map(flattenAttachment));
  } catch (error: any) {
    // The links were created: only the re-read failed.
    logger.error(`[POST /projects/${raw}/attachments] re-read error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

router.post('/projects/:id/attachments',
  hasAnyRole(['user', 'admin']),
  validateBodyFields(bodySchema),
  linkProjectAttachments
);

export default router;
