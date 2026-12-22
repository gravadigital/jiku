import joi from 'joi';
import { Op } from 'sequelize';
import { AttachmentEntityType, Objective, Person, PersonObjective, Project } from '@jiku/models';
import { ErrorCode, Reply, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { validateWith } from '../validate';
import { FILE_IDS_INPUT_MAX, linkFiles } from '../link-files';
import { resolveActor } from '../resolve-actor';
import { isClosedRequirementState, lockRequirementForTask, requirementClosedFailure } from '../requirements/open-tasks';
import { TASK_PRIORITY_VALUES, TaskPriority, resolvePriority } from './priority';
import { taskCreated } from '../../events/domain/task';
import { taskToSnapshot } from '../../events/domain/task-snapshot';
import { getTimeZone } from '../../config';
import { defaultStartDate, startAfterFinish, startDateSchema } from './start-date';

const COMPONENT = 'tasks.new';

export interface TasksNewPayload {
  creator?: string;
  title: string;
  description?: string;
  estimatedFinishDate?: Date | null;
  /** #793 (TAR-37): `YYYY-MM-DD`; absent = the team's current day, `null` = none. */
  startDate?: string | null;
  state?: string;
  area?: string;
  priority?: TaskPriority;
  /** Escape transitorio: número original que manda la api. Ver priority.ts */
  priorityValue?: number;
  projectId: number;
  responsiblePersonIds: number[];
  visibilityLevel?: string;
  requirementId?: number | null;
  fileIds?: number[];
}

/**
 * "task" es el nombre nuevo de "objective": la tabla sigue siendo `objectives`.
 * `responsiblePersonIds` es el nombre nuevo de `personIds`.
 */
const schema = joi.object({
  // OPTIONAL: con sobre es redundante con `actor.id`; sin sobre, `resolveActor` toma el
  // subject. Ver `projects-new.ts` para la nota completa.
  creator: joi.string().optional(),
  title: joi.string().required(),
  description: joi.string().allow('', null).optional(),
  // La columna es STRING, no DATE: se guarda como YYYY-MM-DD. Con `joi.date()` el valor
  // llegaría como objeto Date y Sequelize lo rechaza.
  estimatedFinishDate: joi.date().allow(null).optional().custom((value) =>
    value instanceof Date ? value.toISOString().split('T')[0] : value
  ),
  // #793 (TAR-37): a calendar day; absent = the team's current day (DEC-53), `null` = none.
  startDate: startDateSchema.optional(),
  state: joi.string()
    .valid('backlog', 'activo', 'finalizado', 'cancelado', 'en_revision')
    .default('backlog'),
  // El protocolo lo marcaba como requerido y con default a la vez. Queda opcional con
  // default `desarrollo`, que es lo que se definió al revisarlo.
  area: joi.string()
    .valid('diseño', 'desarrollo', 'gestion', 'investigacion')
    .default('desarrollo'),
  priority: joi.string().valid(...TASK_PRIORITY_VALUES).default(TaskPriority.SinPrioridad),
  projectId: joi.number().integer().required(),
  responsiblePersonIds: joi.array().items(joi.number().integer()).required(),
  visibilityLevel: joi.string().valid('public', 'internal').default('public'),
  requirementId: joi.number().integer().allow(null).optional(),
  priorityValue: joi.number().integer().min(0).max(5).optional(),
  // Campo NUEVO en S-003: hasta ahora este comando no vinculaba archivos, pese a que sus
  // `x-error-codes` declaraban `invalid_attachment_id`. RF-9 exige poder adjuntar archivos a
  // una tarea, así que el comando lo gana de verdad. The maximum of new files is `linkFiles`' (ARC-08).
  fileIds: joi.array().max(FILE_IDS_INPUT_MAX).items(joi.number().integer().positive()).optional(),
});

export const tasksNew: Command<TasksNewPayload, { id: number }> = {
  pattern: 'tasks.new',

  validate(payload: unknown) {
    return validateWith<TasksNewPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<{ id: number }>> {
    const actor = resolveActor(ctx, payload.creator, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Falta el creador de la tarea');
    }

    // #793 · TAR-37 / DEC-53: without a start date the task starts on the team's current day,
    // unless its estimated finish date is earlier; TAR-E19: never a finish before the start.
    const startDate = payload.startDate !== undefined
      ? payload.startDate
      : defaultStartDate(payload.estimatedFinishDate, getTimeZone());
    const datesError = startAfterFinish(startDate, payload.estimatedFinishDate);
    if (datesError) {
      return datesError;
    }

    const project = await Project.findByPk(payload.projectId, { transaction: ctx.transaction });
    if (!project) {
      return failure(ErrorCode.PROJECT_NOT_FOUND, 'Project not found');
    }

    if (payload.responsiblePersonIds.length > 0) {
      const count = await Person.count({
        where: { id: { [Op.in]: payload.responsiblePersonIds } },
        transaction: ctx.transaction,
      });
      if (count !== payload.responsiblePersonIds.length) {
        return failure(ErrorCode.PERSON_NOT_FOUND, 'Person not found');
      }
    }

    if (payload.requirementId !== undefined && payload.requirementId !== null) {
      const requirement = await lockRequirementForTask(payload.requirementId, ctx.transaction);
      if (!requirement || requirement.projectId !== payload.projectId) {
        return failure(
          ErrorCode.REQUIREMENT_PROJECT_MISMATCH,
          'Requirement does not belong to the specified project'
        );
      }
      // #357 · TAR-31 / TAR-E16: no task is created in a resolved or cancelled requirement. The
      // row is read FOR SHARE, so a concurrent resolution waits for this one or this one sees it.
      if (isClosedRequirementState(requirement.state)) {
        return requirementClosedFailure();
      }
    }


    const task = await Objective.create(
      {
        title: payload.title,
        description: payload.description,
        estimatedFinishDate: payload.estimatedFinishDate ?? null,
        startDate,
        state: payload.state,
        area: payload.area,
        priority: resolvePriority(payload.priority, payload.priorityValue),
        projectId: payload.projectId,
        visibilityLevel: payload.visibilityLevel,
        requirementId: payload.requirementId ?? null,
        createdBy: actor,
      },
      { transaction: ctx.transaction }
    );

    // Vincular DESPUÉS de crear el `Objective`: hace falta su id como `entityId`. Igual que en
    // `requirements-new.ts`, la validación tardía es segura por ADR-003 — si la titularidad de
    // un archivo falla, el rollback del despachador descarta la tarea Y sus asignaciones.
    //
    // La tabla es `objectives` y el `entity_type` del vínculo es `objective`: el vocabulario
    // del bus dice `task`, la base dice `objective` (convención `contract-translation`).
    // `fileIds` NO se traduce: la columna es `file_id` y el nombre coincide.
    //
    // Se pasa el ACTOR YA RESUELTO, no `payload.creator`: `resolveActor` es pura, así que
    // resolverla de nuevo adentro de `linkFiles` con el mismo `ctx` da el mismo resultado, pero
    // pasar el valor ya resuelto documenta que es EL MISMO actor que `createdBy`.
    if (payload.fileIds && payload.fileIds.length > 0) {
      const linkError = await linkFiles({
        fileIds: payload.fileIds,
        actor,
        entityType: AttachmentEntityType.Objective,
        entityId: task.id,
        ctx,
      });
      if (linkError) {
        return linkError;
      }
    }

    // El primero de la lista queda como líder.
    await Promise.all(
      payload.responsiblePersonIds.map((personId, index) =>
        PersonObjective.create(
          { personId, objectiveId: task.id, isLeader: index === 0 },
          { transaction: ctx.transaction }
        )
      )
    );

    // EL EVENTO SE ARMA ACÁ, AL FINAL — DESPUÉS de crear las filas de `PersonObjective` y
    // DESPUÉS del posible `return linkError` de arriba (REQ-014 / S-065, Task 3): el `snapshot`
    // tiene que reflejar el estado COMPLETO de la tarea (con sus responsables ya vinculados), y
    // un alta que no llega a este punto NUNCA declara un evento.
    //
    // EL COMANDO DECLARA, NO PUBLICA (ADR-003): no tiene acceso a `commit`/`rollback` y por lo
    // tanto no puede saber si esta escritura sobrevive. Quien publica es el despachador, después
    // del commit.
    const reply = success({ id: task.id });
    reply.events = [
      taskCreated({
        task: { id: task.id, projectId: task.projectId },
        actorId: actor,
        // `ctx.actor` es el sobre de identidad completo (con `name`/`email` si vinieron), no el
        // string ya resuelto por `resolveActor` — es la fuente del fallback `name` -> `email` ->
        // `id` de `resolveEventActor()`. `undefined` en el canal directo.
        actorEnvelope: ctx.actor,
        actorName: ctx.actorName,
        // El payload TAL CUAL, no una relectura de `people_objectives`: es la única fuente fiel
        // al orden semántico (el primero es el líder).
        snapshot: taskToSnapshot(task, payload.responsiblePersonIds),
      }),
    ];
    // NO ES `success(data, events)`: la firma de `success()` no cambia. Los eventos se adjuntan
    // al objeto ya construido, el mismo patrón condicional con que `failure()` agrega
    // `errorDetails` — la clave aparece solo cuando hay algo.
    return reply;
  },
};

export default tasksNew;
