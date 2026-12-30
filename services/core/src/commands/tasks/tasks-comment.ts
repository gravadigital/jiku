import joi from 'joi';
import { AttachmentEntityType, Objective, ObjectiveActivity, activityVisibilityLevel } from '@jiku/models';
import { ErrorCode, Reply, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { validateWith } from '../validate';
import { FILE_IDS_INPUT_MAX, linkFiles } from '../link-files';
import { resolveActor } from '../resolve-actor';
import { taskCommentCreated } from '../../events/domain/task';
import { readTaskResponsiblePersonIds, taskToSnapshot } from '../../events/domain/task-snapshot';
import { readCommentFileIds } from '../../events/domain/requirement-snapshot';

const COMPONENT = 'tasks.comment';

export interface TasksCommentPayload {
  author?: string;
  comment: string;
  visibilityLevel?: activityVisibilityLevel;
  fileIds?: number[];
}

const schema = joi.object({
  // OPTIONAL: ver la nota de `projects-new.ts`.
  author: joi.string().optional(),
  comment: joi.string().required(),
  visibilityLevel: joi.string()
    .valid('public', 'internal')
    .default(activityVisibilityLevel.Internal),
  // La web siempre manda este campo, aunque el array esté vacío: por eso acepta `[]` y no
  // solo la ausencia. Joi only bounds the input; the maximum of new files (ARC-08) is
  // applied by `linkFiles`.
  fileIds: joi.array().max(FILE_IDS_INPUT_MAX).items(joi.number().integer().positive()).optional(),
});

export const tasksComment: Command<TasksCommentPayload, { id: number }> = {
  pattern: 'tasks.{id}.comment',

  validate(payload: unknown) {
    return validateWith<TasksCommentPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<{ id: number }>> {
    const actor = resolveActor(ctx, payload.author, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Falta el autor del comentario');
    }

    // La api no verificaba que la tarea existiera: comentar sobre un id inexistente
    // fallaba por la foreign key con un 500. Acá se valida y se responde el código del
    // protocolo. Ver _jflow/apis/core.asyncapi.yaml.
    const task = await Objective.findByPk(ctx.params.id, { transaction: ctx.transaction });
    if (!task) {
      return failure(ErrorCode.OBJECTIVE_NOT_FOUND, 'Objective not found');
    }

    const comment = await ObjectiveActivity.create(
      {
        objectiveId: task.id,
        typeOfActivity: 'comment',
        newValue: payload.comment,
        previousValue: '',
        changedBy: actor,
        visibilityLevel: payload.visibilityLevel,
      },
      { transaction: ctx.transaction }
    );

    // El vínculo se crea contra el comentario recién creado, sin ningún draft de por medio.
    // La rama que aceptaba el `comment_draft` viejo desapareció: el backfill de S-001 ya
    // resolvió esas filas.
    if (payload.fileIds && payload.fileIds.length > 0) {
      const linkError = await linkFiles({
        fileIds: payload.fileIds,
        actor,
        entityType: AttachmentEntityType.ObjectiveComment,
        entityId: comment.id,
        ctx,
      });
      if (linkError) {
        return linkError;
      }
    }

    // EL EVENTO SE ARMA ACÁ, AL FINAL — después de `linkFiles` y de todo `return linkError` de
    // arriba (REQ-014 / S-065, Task 5): un comentario cuyo vínculo de archivo falla no llega a
    // este punto y no declara nada (CA-5).
    const responsiblePersonIds = await readTaskResponsiblePersonIds(task.id, ctx.transaction);
    const reply = success({ id: comment.id });
    reply.events = [
      taskCommentCreated({
        task: { id: task.id, projectId: task.projectId },
        actorId: actor,
        actorEnvelope: ctx.actor,
        actorName: ctx.actorName,
        snapshot: taskToSnapshot(task, responsiblePersonIds),
        comment: {
          id: comment.id,
          body: comment.newValue,
          // LEÍDO DESPUÉS de `linkFiles` (D-3): antes devolvería `[]` siempre. El `entityType`
          // es EXPLÍCITO (`ObjectiveComment`, no `Objective` — ese es el vínculo a la TAREA).
          fileIds: await readCommentFileIds(
            comment.id,
            AttachmentEntityType.ObjectiveComment,
            ctx.transaction
          ),
        },
        // El de la RAÍZ es el del COMENTARIO (`comment.visibilityLevel`), no
        // `snapshot.visibilityLevel` (el de la tarea): un comentario `internal` sobre una tarea
        // `public` es válido.
        visibilityLevel: comment.visibilityLevel,
      }),
    ];
    return reply;
  },
};

export default tasksComment;
