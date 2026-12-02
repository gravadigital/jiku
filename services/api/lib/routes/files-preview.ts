import { Request, Response, Router } from 'express';
import { sendCommand } from '../utils/bus/send-command';
import { DownloadTicket, redirectToPresigned } from '../utils/bus/download-ticket';
import validateToken from '../utils/middlewares/validate-token';

const router: Router = Router();

/**
 * Preview of a file BY ITS `fileId`, without going through any link (REQ-001, S-005).
 *
 * A file without a link is a VALID STATE: a user who uploaded three files and has not saved the
 * requirement yet must be able to preview them, and both frontends show the preview before saving.
 * With no link there is no `attachments` id to ask with, so this path takes the file id.
 *
 * THE ROUTE ITSELF CHECKS ONLY THE JWT: no `hasAnyRole`, no `user_project_permissions`. Who reaches
 * which file is decided by core when it answers `files.{fileId}.request-download` (CON-11, GAR-13,
 * GAR-35, since #628): a team member reaches any file; a client user only a file with a live link to
 * the project, a `public` requirement or a `public` comment of a `public` requirement of a project
 * it has permission on — or, with no live link, a file it uploaded — and otherwise gets
 * `access_denied` (403). Do not duplicate that rule here: core owns it.
 */
async function previewFile(req: Request, res: Response) {
  const fileId = parseInt(req.params.id as string);
  if (isNaN(fileId)) {
    return res.status(400).json({ code: 'invalid_id', message: 'File ID must be a valid integer' });
  }

  // NO se consulta la base: la existencia, la retención y el `byte_status` los valida core,
  // que es el dueño del storage. Traducir esas reglas acá sería duplicarlas en dos servicios
  // y dejarlas divergir. Por eso este handler es el más corto de la story: es la señal de
  // que el corte de responsabilidades cierra.
  const data = await sendCommand<DownloadTicket>(
    res,
    `files.${fileId}.request-download`,
    { disposition: 'inline' }
  );
  if (!data) return;

  return redirectToPresigned(req, res, data, 'inline');
}

router.get('/files/:id/preview', validateToken, previewFile);

export default router;
