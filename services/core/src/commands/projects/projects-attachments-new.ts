import joi from 'joi';
import { Attachment, AttachmentEntityType, Project } from '@jiku/models';
import { ErrorCode, Reply, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { validateWith } from '../validate';
import { resolveActor } from '../resolve-actor';
import { FILE_IDS_INPUT_MAX, linkFiles } from '../link-files';

const COMPONENT = 'projects.attachments.new';

export interface ProjectsAttachmentsNewPayload {
  author?: string;
  fileIds: number[];
}

export interface ProjectsAttachmentsNewData {
  attachments: Array<{ id: number; fileId: number }>;
}

const schema = joi.object({
  author: joi.string().optional(),
  fileIds: joi
    .array()
    .min(1)
    .max(FILE_IDS_INPUT_MAX)
    .items(joi.number().integer().positive())
    .required(),
});

/**
 * Links files the actor uploaded to a project (ARC-35, #134).
 *
 * Additive: the files already linked to the project are skipped, not linked twice, and are not
 * validated again (they were when they were linked; a file's owner never changes). The new ones go
 * through the same rules as linking to a requirement (`linkFiles`: ARC-E5, ARC-E6, ARC-E7), in the
 * dispatcher's transaction. At most «máximo de archivos por operación» files NEW to the project
 * per call (ARC-08, REQ-E10): the ones already linked do not count. Replies with the links it
 * created, possibly none.
 */
export const projectsAttachmentsNew: Command<
  ProjectsAttachmentsNewPayload,
  ProjectsAttachmentsNewData
> = {
  pattern: 'projects.{id}.attachments.new',

  validate(payload: unknown) {
    return validateWith<ProjectsAttachmentsNewPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<ProjectsAttachmentsNewData>> {
    // The id comes from the subject as a string; a non-integer one cannot name a project, and
    // handing it to PostgreSQL would turn it into an `internal_error`.
    const projectId = Number(ctx.params.id);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return failure(ErrorCode.PROJECT_NOT_FOUND, 'Proyecto no encontrado');
    }

    // Locked FOR UPDATE: two links to the same project at once are serialized, so the second
    // reads the links the first created and never links a file twice (ARC-35). Under READ
    // COMMITTED a plain read of the existing links would let both insert the same file.
    const project = await Project.findByPk(projectId, {
      attributes: ['id'],
      transaction: ctx.transaction,
      lock: ctx.transaction.LOCK.UPDATE,
    });
    if (!project) {
      return failure(ErrorCode.PROJECT_NOT_FOUND, 'Proyecto no encontrado');
    }

    const actor = resolveActor(ctx, payload.author, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Invalid field - "author" is required');
    }

    const existing = await Attachment.findAll({
      attributes: ['fileId'],
      where: { entityType: AttachmentEntityType.Project, entityId: projectId },
      transaction: ctx.transaction,
    });
    const alreadyLinked = new Set(existing.map((attachment) => attachment.fileId));
    const toLink = [...new Set(payload.fileIds)].filter((fileId) => !alreadyLinked.has(fileId));

    const failed = await linkFiles({
      fileIds: toLink,
      actor,
      entityType: AttachmentEntityType.Project,
      entityId: projectId,
      ctx,
    });
    if (failed) {
      return failed;
    }

    if (toLink.length === 0) {
      return success({ attachments: [] });
    }

    const created = await Attachment.findAll({
      attributes: ['id', 'fileId'],
      where: {
        entityType: AttachmentEntityType.Project,
        entityId: projectId,
        fileId: toLink,
      },
      order: [['id', 'ASC']],
      transaction: ctx.transaction,
    });

    return success({
      attachments: created.map((attachment) => ({
        id: attachment.id,
        fileId: attachment.fileId as number,
      })),
    });
  },
};

export default projectsAttachmentsNew;
