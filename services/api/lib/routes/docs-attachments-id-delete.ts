import { Request, Response, Router } from 'express';
import logger from '../logger';
import { moduleCommand } from '../modules/client';
import { isUlid, respondDocsNotFound } from '../modules/docs/ids';
import hasAnyRole from '../utils/middlewares/has-any-role';
import requireModule from '../utils/middlewares/require-module';

const router: Router = Router();

async function deleteAttachment(req: Request, res: Response) {
  const id = String(req.params.id);
  // The `id` goes into the NATS subject (`attachments.{id}.delete`): its shape is checked before
  // the bus, so a `.`, `*` or `>` cannot inject tokens (ADR-002).
  if (!isUlid(id)) return respondDocsNotFound(res, 'attachment_not_found');

  try {
    // Who may remove it is the module's call, with the person's identity (DEC-T20, DEC-58): the
    // api only passes the request on. `permission_denied` → 403, `attachment_not_found` → 404.
    const data = await moduleCommand(res, 'docs', `attachments.${id}.delete`, {});
    if (!data) return;
    return res.status(200).json(data);
  } catch (error: any) {
    logger.error(`DELETE /api/docs/attachments/:id deleteAttachment error: ${error.message}`);
    return res.status(500).json({ code: 'internal_error', message: 'Internal error' });
  }
}

/**
 * @name Delete document attachment
 * @description Quita un adjunto de un documento (requirement 792, DOC-26): publica el comando
 * `attachments.{id}.delete` de jiku-docs con la identidad de la persona. El path es todo su input.
 * @route {DELETE} /api/docs/attachments/:id
 * @response {200} OK - `{ id }`
 * @response {403} Access denied / permission_denied
 * @response {404} Attachment not found / module not installed
 * @response {503} Module unavailable
 * @response {504} Gateway timeout
 */
router.delete('/docs/attachments/:id', requireModule('docs'), hasAnyRole(['admin', 'user']), deleteAttachment);

export default router;
