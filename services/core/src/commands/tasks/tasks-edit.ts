import joi from 'joi';
import { Op } from 'sequelize';
import { AttachmentEntityType, Objective, ObjectiveActivity, Person, PersonObjective, Requirement } from '@jiku/models';
import { DomainEvent, ErrorCode, Reply, TaskSnapshot, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { pickPresent, validateWith } from '../validate';
import { FILE_IDS_INPUT_MAX, syncFileLinks } from '../link-files';
import { resolveActor } from '../resolve-actor';
import { isClosedRequirementState, lockRequirementForTask, requirementClosedFailure } from '../requirements/open-tasks';
import { TASK_PRIORITY_VALUES, TaskPriority, resolvePriority } from './priority';
import { activityVisibility } from './activity';
import { taskAssigned, taskStateChanged, taskUpdated } from '../../events/domain/task';
import { readTaskResponsiblePersonIds, taskToSnapshot } from '../../events/domain/task-snapshot';
import { diffResponsibles } from '../../events/domain/responsibles-diff';
import { dayOf, startAfterFinish, startDateSchema } from './start-date';

const COMPONENT = 'tasks.edit';

export interface TasksEditPayload {
  editor?: string;
  title?: string;
  description?: string | null;
  estimatedFinishDate?: Date | null;
  /** #793 (TAR-37): `YYYY-MM-DD`; absent = unchanged, `null` = emptied. */
  startDate?: string | null;
  state?: string;
  area?: string;
  priority?: TaskPriority;
  /** Escape transitorio: número original que manda la api. Ver priority.ts */
  priorityValue?: number;
  responsiblePersonIds?: number[];
  visibilityLevel?: string;
  requirementId?: number | null;
  fileIds?: number[];
}

/**
 * Sin campos requeridos: toda edición es parcial.
 *
 * Un campo ausente se deja como estaba; para vaciarlo hay que mandar null explícito.
 *
 * `editor` es OPCIONAL en el esquema, no obstante `objective_activity.changed_by` tener una
 * foreign key contra `users`: con sobre, `resolveActor` toma `actor.id` y el campo sería
 * redundante; sin sobre, sale del subject. Lo que sigue siendo obligatorio es que ALGUNA de
 * las dos fuentes produzca un actor — lo exige `execute()`, no Joi, porque Joi no ve el sobre
 * (lo extrae el despachador antes de validar). Ver _jflow/apis/core.asyncapi.yaml.
 */
const schema = joi.object({
  editor: joi.string().optional(),
  title: joi.string().optional(),
  description: joi.string().allow('', null).optional(),
  // Ver tasks-new: la columna es STRING.
  estimatedFinishDate: joi.date().allow(null).optional().custom((value) =>
    value instanceof Date ? value.toISOString().split('T')[0] : value
  ),
  // #793 (TAR-37): absent = unchanged, `null` = emptied.
  startDate: startDateSchema.optional(),
  state: joi.string()
    .valid('backlog', 'activo', 'finalizado', 'cancelado', 'en_revision')
    .optional(),
  area: joi.string().valid('diseño', 'desarrollo', 'gestion', 'investigacion').optional(),
  priority: joi.string().valid(...TASK_PRIORITY_VALUES).optional(),
  responsiblePersonIds: joi.array().items(joi.number().integer()).optional(),
  visibilityLevel: joi.string().valid('public', 'internal').optional(),
  requirementId: joi.number().integer().allow(null).optional(),
  priorityValue: joi.number().integer().min(0).max(5).optional(),
  // Campo NUEVO en S-003, igual que en `tasks-new`. Conjunto COMPLETO: ausente = no se toca,
  // `[]` = desvincular todo.
  fileIds: joi.array().max(FILE_IDS_INPUT_MAX).items(joi.number().integer().positive()).optional(),
});

/** Campos que dejan rastro en `objective_activities`. */
const TRACKED = ['title', 'estimatedFinishDate', 'startDate', 'state', 'area', 'priority', 'description'] as const;

function asComparable(field: string, value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (field === 'startDate') {
    return dayOf(value) ?? '';
  }
  if (field === 'estimatedFinishDate') {
    const date = new Date(value as string);
    return isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
  }
  return String(value);
}

/**
 * #709 · Locks, in this order, the requirements the edit touches FOR SHARE (the task's current one
 * and `targetRequirementId`, ascending) and then the task FOR UPDATE, and returns the task as it is
 * once both are held. Never a requirement after the task: REQ-39 takes the requirement and then its
 * open tasks, and the opposite order could deadlock with it. If a concurrent move changed the
 * task's requirement after the first, unlocked read, its new requirement is not locked: the task's
 * own FOR UPDATE already serializes this edit with a resolution of that requirement, which locks
 * the task too, and a move this edit makes was locked above.
 */
async function lockTaskWithRequirements(
  id: number | string,
  targetRequirementId: number | null | undefined,
  ctx: CommandContext
): Promise<Objective | null> {
  const current = await Objective.findByPk(id, { transaction: ctx.transaction });
  if (!current) {
    return null;
  }
  const requirementIds = [...new Set([current.requirementId, targetRequirementId])]
    .filter((value): value is number => value !== null && value !== undefined)
    .sort((a, b) => a - b);
  for (const requirementId of requirementIds) {
    await lockRequirementForTask(requirementId, ctx.transaction);
  }
  return Objective.findByPk(id, { transaction: ctx.transaction, lock: ctx.transaction.LOCK.UPDATE });
}

export const tasksEdit: Command<TasksEditPayload, void> = {
  pattern: 'tasks.{id}.edit',

  validate(payload: unknown) {
    return validateWith<TasksEditPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<void>> {
    const actor = resolveActor(ctx, payload.editor, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Falta el editor de la tarea');
    }

    // #709 · The task is read only after its requirement (and the one it moves to) is held FOR
    // SHARE, and then locked FOR UPDATE: a confirmed resolution or cancellation of that requirement
    // (REQ-39, `findRequirementForUpdate`) and this edit run one after the other, never on a state
    // read before the other committed (TAR-12, TAR-30). Same order as REQ-39 — requirements first,
    // then tasks — so the two never deadlock.
    const task = await lockTaskWithRequirements(ctx.params.id, payload.requirementId, ctx);
    if (!task) {
      return failure(ErrorCode.OBJECTIVE_NOT_FOUND, 'Objective not found');
    }

    if (payload.responsiblePersonIds && payload.responsiblePersonIds.length > 0) {
      const count = await Person.count({
        where: { id: { [Op.in]: payload.responsiblePersonIds } },
        transaction: ctx.transaction,
      });
      if (count !== payload.responsiblePersonIds.length) {
        return failure(ErrorCode.PERSON_NOT_FOUND, 'Person not found');
      }
    }

    if (payload.requirementId !== undefined && payload.requirementId !== null) {
      // Already held FOR SHARE by `lockTaskWithRequirements`: this read only fetches it.
      const requirement = await Requirement.findByPk(payload.requirementId, { transaction: ctx.transaction });
      if (!requirement || requirement.projectId !== task.projectId) {
        return failure(
          ErrorCode.REQUIREMENT_PROJECT_MISMATCH,
          'Requirement does not belong to the specified project'
        );
      }
      // #357 · TAR-31 / TAR-E16: a task is not moved to a resolved or cancelled requirement.
      // Re-sending the requirement it already has is not a move (the web always sends it).
      if (payload.requirementId !== task.requirementId
        && isClosedRequirementState(requirement.state)) {
        return requirementClosedFailure();
      }
    }


    // #793 · TAR-E19: the task as it would stay (what the edit sends, or what it has) never has
    // an estimated finish date before its start.
    const has = (field: string) => Object.prototype.hasOwnProperty.call(payload, field);
    const datesError = startAfterFinish(
      has('startDate') ? payload.startDate : task.startDate,
      has('estimatedFinishDate') ? payload.estimatedFinishDate : task.estimatedFinishDate
    );
    if (datesError) {
      return datesError;
    }

    // Registrar la actividad ANTES de escribir: hace falta el valor anterior.
    const changedBy = actor;
    const activities = TRACKED.flatMap((field) => {
      if (!Object.prototype.hasOwnProperty.call(payload, field)) {
        return [];
      }
      // `priority` se compara y se registra como número, que es como se guarda.
      const incoming =
        field === 'priority'
          ? resolvePriority(payload.priority, payload.priorityValue)
          : (payload as unknown as Record<string, unknown>)[field];

      const previousValue = asComparable(field, (task as any)[field]);
      const newValue = asComparable(field, incoming);

      if (previousValue === newValue) {
        return [];
      }
      // El paso a vacío no se registra, salvo en las fechas (TAR-12): es el historial
      // que espera ver la web.
      if (newValue === '' && field !== 'estimatedFinishDate' && field !== 'startDate') {
        return [];
      }
      return [{
        typeOfActivity: field,
        previousValue,
        newValue,
        visibilityLevel: activityVisibility(field),
        objectiveId: task.id,
        changedBy,
      }];
    });

    const changes: Record<string, unknown> = pickPresent(payload, [
      'title', 'description', 'estimatedFinishDate', 'startDate', 'state', 'area',
      'visibilityLevel', 'requirementId',
    ]);

    if (Object.prototype.hasOwnProperty.call(payload, 'priority')) {
      changes.priority = resolvePriority(payload.priority, payload.priorityValue);
    }

    // El diff del EVENTO, calculado ACÁ y NO derivado de `activities` (CA-4, D-2): ese array
    // aplica dos reglas que son DEL HISTORIAL y no del contrato de eventos —coacciona los
    // valores a string con `asComparable` y OMITE el paso a vacío—, así que limpiar la
    // descripción no dejaría fila de historial pero SÍ tiene que emitir `task.updated`, con
    // `to: null`. Se captura ANTES del update porque el modelo `Objective` no tiene
    // `activityLog`: después del `update` Sequelize ya reseteó `_previousDataValues` y el valor
    // anterior no existe en ninguna parte. Las variables existen SIEMPRE, corra o no el
    // `update` de abajo: si no corre, la comparación posterior da "no cambió nada".
    const previousTitle = task.title;
    const previousDescription = task.description;
    const previousState = task.state;

    if (Object.keys(changes).length > 0) {
      await task.update(changes, { transaction: ctx.transaction });
    }

    // LECTURA PREVIA (D-2, S-066): el ÚNICO momento en que la tabla todavía tiene el conjunto
    // VIEJO de responsables — el `destroy` de abajo borra a los que salen. A diferencia de
    // `requirements-edit.ts` (que hace `destroy` TOTAL + `create`), acá el `destroy` solo borra
    // los que ya no vienen (`notIn`) y el `upsert` PRESERVA el `created_at` de los que se
    // mantienen — pero eso no cambia esta lectura: el diff se computa sobre ids, y después del
    // `destroy` los removidos ya no están en la tabla.
    const previousResponsibleIds = payload.responsiblePersonIds
      ? await readTaskResponsiblePersonIds(task.id, ctx.transaction)
      : null;

    // Reemplazo total de responsables, igual que la api.
    if (payload.responsiblePersonIds) {
      await PersonObjective.destroy({
        where: {
          objectiveId: task.id,
          personId: { [Op.notIn]: payload.responsiblePersonIds },
        },
        transaction: ctx.transaction,
      });
      await Promise.all(
        payload.responsiblePersonIds.map((personId, index) =>
          PersonObjective.upsert(
            { personId, objectiveId: task.id, isLeader: index === 0 },
            { transaction: ctx.transaction }
          )
        )
      );
    }

    // El diff (D-1, D-5): `added`/`removed`/`leaderId` los calcula EL EMISOR. `changed`
    // distingue un reemplazo real de un payload que reenvía la misma lista.
    const assignment = payload.responsiblePersonIds
      ? diffResponsibles(previousResponsibleIds!, payload.responsiblePersonIds)
      : null;

    // Conjunto COMPLETO de vínculos, misma semántica que `requirements.{id}.edit`. NO genera
    // entrada de historial: ningún criterio de aceptación lo pide y `TRACKED` no lo incluye a
    // propósito —agregarlo sería alcance inventado—.
    if (payload.fileIds !== undefined) {
      const linkError = await syncFileLinks({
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

    await Promise.all(
      activities.map((activity) =>
        ObjectiveActivity.create(activity, { transaction: ctx.transaction })
      )
    );

    // LOS EVENTOS SE ARMAN ACÁ, AL FINAL — después del reemplazo de responsables y después de
    // todo `return linkError` de arriba (REQ-014 / S-065, Task 4): el `snapshot` tiene que
    // reflejar el estado COMPLETO de la tarea, y un `edit` que falla no llega a este punto.
    //
    // Comparar `!==` sobre los VALORES, no `String(...)`: la coacción a string es justamente lo
    // que `asComparable` hace y lo que el evento no debe hacer. Un `edit` que manda el mismo
    // valor que ya tenía no cambió nada y no debe emitir.
    const stateChanged = task.state !== previousState;
    const titleChanged = task.title !== previousTitle;
    const descriptionChanged = task.description !== previousDescription;

    const reply = success<void>();

    // Desde S-066, un `edit` que SOLO reemplaza responsables (`assignment?.changed`) TAMBIÉN
    // declara evento (`task.assigned`), además de los tres cambios ya cubiertos por S-065. La
    // condición se ENSANCHA (D-7) y no se duplica: `assigned` reusa el mismo
    // `responsiblePersonIds`/`snapshot` que `stateChanged`/`titleChanged`/`descriptionChanged`.
    // Y sigue habiendo un caso que NO emite nada: la misma lista en el mismo orden (D-5), o
    // cualquier otro campo sin evento (`priority`, por ejemplo).
    if (stateChanged || titleChanged || descriptionChanged || assignment?.changed) {
      // `responsiblePersonIds` sale del PAYLOAD cuando está presente (la única fuente fiel al
      // orden), y de la lectura ordenada cuando no — se llama DESPUÉS del bloque de reemplazo
      // de responsables de arriba, para que la lista del `snapshot` sea la que quedó escrita.
      const responsiblePersonIds = payload.responsiblePersonIds
        ?? await readTaskResponsiblePersonIds(task.id, ctx.transaction);
      // El `snapshot` se construye UNA VEZ, sobre la instancia ya actualizada (el hook
      // `setFinishedAt` ya escribió `finishedAt`), y se comparte entre los hasta dos eventos.
      const snapshot = taskToSnapshot(task, responsiblePersonIds);
      const entity = { id: task.id, projectId: task.projectId };
      const events: DomainEvent<TaskSnapshot>[] = [];

      if (stateChanged) {
        events.push(taskStateChanged({
          task: entity,
          actorId: actor,
          actorEnvelope: ctx.actor,
          actorName: ctx.actorName,
          snapshot,
          from: previousState,
          to: task.state,
        }));
      }

      if (titleChanged || descriptionChanged) {
        events.push(taskUpdated({
          task: entity,
          actorId: actor,
          actorEnvelope: ctx.actor,
          actorName: ctx.actorName,
          snapshot,
          title: titleChanged ? { from: previousTitle, to: task.title } : undefined,
          description: descriptionChanged
            ? { from: previousDescription, to: task.description }
            : undefined,
        }));
      }

      // `assigned` VA ÚLTIMO (D-6), igual que en `requirements-edit.ts`: no hay razón semántica
      // para otro orden, y appendear acá deja los lotes existentes de S-065 byte a byte iguales.
      if (assignment?.changed) {
        events.push(taskAssigned({
          task: entity,
          actorId: actor,
          actorEnvelope: ctx.actor,
          actorName: ctx.actorName,
          snapshot,
          from: assignment.from,
          to: assignment.to,
          added: assignment.added,
          removed: assignment.removed,
          leaderId: assignment.leaderId,
        }));
      }

      // Orden `task.state.changed` -> `task.updated` -> `task.assigned`. Un `reply.events = []`
      // no publicaría nada, pero cambia el envelope del `Reply` — por eso se asigna SOLO cuando
      // hay algo (criterio 12): un `edit` de `priority` sigue devolviendo un `Reply` idéntico al
      // de antes de esta story.
      reply.events = events;
    }

    return reply;
  },
};

export default tasksEdit;
