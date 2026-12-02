import { Op, Transaction } from 'sequelize';
import { Objective, ObjectiveActivity, Requirement, RequirementState } from '@jiku/models';
import { DomainEvent, ErrorCode, Reply, failure } from '@jiku/nats-protocol';
import { CommandContext } from '../types';
import { activityVisibility } from '../tasks/activity';
import { taskStateChanged } from '../../events/domain/task';
import { readTaskResponsiblePersonIds, taskToSnapshot } from '../../events/domain/task-snapshot';

/** #357 · The task states that count as open (REQ-39): neither `finalizado` nor `cancelado`. */
export const OPEN_TASK_STATES = ['backlog', 'activo', 'en_revision'] as const;

/** #357 · The requirement states that close it for tasks (REQ-39, TAR-31). */
const CLOSED_REQUIREMENT_STATES: string[] = [RequirementState.Resuelto, RequirementState.Cancelado];

export function isClosedRequirementState(state: string | null | undefined): boolean {
  return state !== null && state !== undefined && CLOSED_REQUIREMENT_STATES.includes(state);
}

/**
 * Reads the requirement locked FOR UPDATE: a `tasks.new` that targets it, and a `tasks.{id}.edit` of
 * a task in it or that moves a task to it (#709), take the row FOR SHARE (`lockRequirementForTask`),
 * so the count and the closing of open tasks below and a task created or edited concurrently can
 * never interleave (REQ-39, TAR-31, TAR-12).
 */
export function findRequirementForUpdate(
  id: number | string,
  transaction: Transaction
): Promise<Requirement | null> {
  return Requirement.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
}

/** The requirement a task is created in or moved to, locked FOR SHARE (see above). */
export function lockRequirementForTask(
  id: number,
  transaction: Transaction
): Promise<Requirement | null> {
  return Requirement.findByPk(id, { transaction, lock: transaction.LOCK.SHARE });
}

export function requirementClosedFailure(): Reply<never> {
  return failure(
    ErrorCode.REQUIREMENT_CLOSED,
    'No se pueden agregar tareas a un requisito resuelto o cancelado'
  ) as Reply<never>;
}

interface CloseOpenTasksInput {
  requirement: Requirement;
  /** The state the requirement is moving to. */
  to: string;
  /** `closeOpenTasks` of the payload: the explicit confirmation (REQ-39). */
  confirmed: boolean;
  actorId: string;
  ctx: CommandContext;
}

type CloseOpenTasksResult =
  | { failure: Reply<never> }
  | { events: DomainEvent[] };

/**
 * #357 · REQ-39 / REQ-E20. Run it BEFORE writing the requirement, with the row already locked.
 *
 * - The requirement is not moving to `resuelto` / `cancelado`: nothing to do.
 * - It has open tasks and the caller did not confirm: refuse with the count, nothing written.
 * - Confirmed: every open task moves to `finalizado` (resolved) or `cancelado` (cancelled), with
 *   its public state activity entry authored by the actor (TAR-12), `finishedAt` from the model
 *   hook (TAR-11) and its `task.state.changed` event (TAR-30). Closed tasks are not touched.
 */
export async function closeOpenTasks(input: CloseOpenTasksInput): Promise<CloseOpenTasksResult> {
  const { requirement, to, confirmed, actorId, ctx } = input;
  if (!isClosedRequirementState(to)) {
    return { events: [] };
  }

  const openTasks = await Objective.findAll({
    where: { requirementId: requirement.id, state: { [Op.in]: [...OPEN_TASK_STATES] } },
    order: [['id', 'ASC']],
    transaction: ctx.transaction,
    lock: ctx.transaction.LOCK.UPDATE,
  });

  if (openTasks.length === 0) {
    return { events: [] };
  }

  if (!confirmed) {
    const count = openTasks.length;
    // The text REQ-E20 fixes, for every count: the frontends phrase the singular in the dialog.
    return {
      failure: failure(
        ErrorCode.REQUIREMENT_HAS_OPEN_TASKS,
        `El requisito tiene ${count} tareas abiertas: confirmá cerrarlas para continuar`,
        { openTasks: count }
      ) as Reply<never>,
    };
  }

  const target = to === RequirementState.Resuelto ? 'finalizado' : 'cancelado';
  const events: DomainEvent[] = [];

  for (const task of openTasks) {
    const previous = task.state;
    await task.update({ state: target }, { transaction: ctx.transaction });
    await ObjectiveActivity.create(
      {
        typeOfActivity: 'state',
        previousValue: String(previous),
        newValue: target,
        visibilityLevel: activityVisibility('state'),
        objectiveId: task.id,
        changedBy: actorId,
      },
      { transaction: ctx.transaction }
    );
    const responsiblePersonIds = await readTaskResponsiblePersonIds(task.id, ctx.transaction);
    events.push(taskStateChanged({
      task: { id: task.id, projectId: task.projectId },
      actorId,
      actorEnvelope: ctx.actor,
      actorName: ctx.actorName,
      snapshot: taskToSnapshot(task, responsiblePersonIds),
      from: previous,
      to: target,
    }) as DomainEvent);
  }

  return { events };
}
