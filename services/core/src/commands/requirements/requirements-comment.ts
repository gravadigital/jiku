import joi from 'joi';
import { AttachmentEntityType, Requirement, RequirementActivity, RequirementActivityType, RequirementVisibilityLevel, VisibilityLevel } from '@jiku/models';
import { ErrorCode, NotificationDeclaration, Reply, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { validateWith } from '../validate';
import { FILE_IDS_INPUT_MAX, linkFiles } from '../link-files';
import { resolveActor } from '../resolve-actor';
import { requirementCommentCreated } from '../../events/domain/requirement';
import { readCommentFileIds, readResponsiblePersonIds, requirementToSnapshot, resolveRecipients } from '../../events/domain/requirement-snapshot';
import { defaultCommentVisibility, rejectNonPublicComment } from './client-user-rules';

const COMPONENT = 'requirements.comment';

export interface RequirementsCommentPayload {
  author?: string;
  comment: string;
  visibilityLevel?: VisibilityLevel;
  fileIds?: number[];
}

const schema = joi.object({
  // OPTIONAL: ver la nota de `projects-new.ts`.
  author: joi.string().optional(),
  comment: joi.string().required(),
  // No Joi default: without visibility the comment is `internal` for the team and `public` for a
  // client user (CON-09, #629), and only `execute` knows the caller class.
  visibilityLevel: joi.string()
    .valid(...Object.values(VisibilityLevel))
    .optional(),
  // Archivos a vincular al comentario. Joi only bounds the input; the maximum of new files
  // (ARC-08, REQ-E10) is applied by `linkFiles`.
  fileIds: joi.array().max(FILE_IDS_INPUT_MAX).items(joi.number().integer().positive()).optional(),
});

export const requirementsComment: Command<RequirementsCommentPayload, { id: number }> = {
  pattern: 'requirements.{id}.comment',

  validate(payload: unknown) {
    return validateWith<RequirementsCommentPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<{ id: number }>> {
    const actor = resolveActor(ctx, payload.author, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Falta el autor del comentario');
    }

    const requirement = await Requirement.findByPk(ctx.params.id, {
      transaction: ctx.transaction,
    });
    if (!requirement) {
      return failure(ErrorCode.REQUIREMENT_NOT_FOUND, 'Requirement not found');
    }

    // #629 (GAR-36): a client user leaves only public comments on public requirements.
    const visibilityLevel = payload.visibilityLevel ?? defaultCommentVisibility(ctx.callerClass);
    const notPublic = rejectNonPublicComment(ctx.callerClass, visibilityLevel, requirement.visibilityLevel);
    if (notPublic) {
      return notPublic;
    }

    const activity = await RequirementActivity.create(
      {
        typeOfActivity: RequirementActivityType.Comment,
        previousValue: '',
        newValue: payload.comment,
        visibilityLevel,
        requirementId: requirement.id,
        changedBy: actor,
      },
      { transaction: ctx.transaction }
    );

    // El vínculo se crea contra el comentario que ACABA DE CREARSE. Ya no interviene ningún
    // `entityType` de draft —desapareció también la rama que aceptaba el `comment_draft`
    // viejo, porque el backfill de S-001 ya resolvió esas filas y no le queda a quién servir—.
    //
    // El test que importa acá no es que devuelva `file_not_owned`: es que NO QUEDE EL
    // COMENTARIO. Lo garantiza el rollback del despachador (ADR-003).
    if (payload.fileIds && payload.fileIds.length > 0) {
      const linkError = await linkFiles({
        fileIds: payload.fileIds,
        actor,
        entityType: AttachmentEntityType.RequirementComment,
        entityId: activity.id,
        ctx,
      });
      if (linkError) {
        return linkError;
      }
    }

    // EL EVENTO SE ARMA ACÁ, AL FINAL — después de `linkFiles` y de todo `return linkError` de
    // arriba (S-064, Task 6): un comentario cuyo vínculo de archivo falla no llega a este punto
    // y no declara nada (CA-5).
    const responsiblePersonIds = await readResponsiblePersonIds(requirement.id, ctx.transaction);
    const reply = success({ id: activity.id });
    reply.events = [
      requirementCommentCreated({
        requirement: { id: requirement.id, projectId: requirement.projectId },
        actorId: actor,
        actorEnvelope: ctx.actor,
        actorName: ctx.actorName,
        snapshot: requirementToSnapshot(requirement, responsiblePersonIds),
        recipients: await resolveRecipients(requirement.id, responsiblePersonIds, ctx.transaction),
        comment: {
          id: activity.id,
          body: activity.newValue,
          // LEÍDO DESPUÉS de `linkFiles` (D-5): antes devolvería `[]` siempre. Una sola fuente
          // para el mismo campo del contrato, aunque `payload.fileIds` diría lo mismo acá.
          fileIds: await readCommentFileIds(
            activity.id,
            AttachmentEntityType.RequirementComment,
            ctx.transaction
          ),
        },
        // El de la RAÍZ es el del COMENTARIO (`activity.visibilityLevel`), no
        // `snapshot.visibilityLevel` (el del requisito, tres líneas más arriba): un comentario
        // `internal` sobre un requisito `public` es válido (CA-5, D-1).
        visibilityLevel: activity.visibilityLevel,
      }),
    ];
    // LA DOBLE CONDICIÓN DE VISIBILIDAD, EXPLÍCITA (CA-6): requisito `public` Y comentario
    // `public` — los dos defaults van en DIRECCIONES OPUESTAS (`requirements.visibility_level`
    // default `public`, `requirement_activities.visibility_level` default `internal`), así que
    // un comentario del equipo sin `visibilityLevel` explícito NO notifica aunque el requisito sea
    // público. El de un usuario de cliente sin visibilidad es `public` (CON-09, #629).
    //
    // Esta condición se escribe ACÁ aunque la regla 1 del escritor (S-071) haría lo mismo: el
    // `push` de notificación tiene que vivir ESTRUCTURALMENTE solo donde corresponde (CA-7), no
    // delegar toda la decisión al escritor. Las dos capas son deliberadamente redundantes — la
    // del comando es la intención declarada, la del escritor es la barrera de seguridad.
    //
    // SE LEE `activity.visibilityLevel`, NO `payload.visibilityLevel`: `activity` es la fila
    // escrita, con el default ya aplicado por Joi — mismo precedente que el evento de arriba
    // (línea 108: "El de la RAÍZ es el del COMENTARIO").
    if (
      activity.visibilityLevel === VisibilityLevel.Public
      && requirement.visibilityLevel === RequirementVisibilityLevel.Public
    ) {
      // `commentId` ES OBLIGATORIO en `data`: sin él, `passesVisibility()` del escritor nunca
      // mira el comentario y solo confirma que el requisito es público — la mitad de la regla 1
      // que chequea el comentario se activa por esta forma, no por el `type`.
      const notifications: NotificationDeclaration[] = [
        {
          type: 'requirement.comment.created',
          entity: { type: 'requirement', id: requirement.id, projectId: requirement.projectId },
          data: { comment: activity.newValue, commentId: activity.id },
        },
      ];
      reply.notifications = notifications;
    }
    return reply;
  },
};

export default requirementsComment;
