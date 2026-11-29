import { Transaction } from 'sequelize';
import { RequirementState, RequirementVisibilityLevel, User, UserProjectPermission, VisibilityLevel } from '@jiku/models';
import { ErrorCode, Reply, failure } from '@jiku/nats-protocol';
import { CallerClass } from '../../caller-class';

/**
 * What a client user writes in requirements (#629: INV-19, GAR-36, DEC-23).
 *
 * A caller of external class reaches `requirements.new` and `requirements.{id}.comment` only
 * because the portal publishes them on its behalf. Core does not trust the route to filter: it
 * accepts from that caller only what the portal does and rejects the rest before writing.
 *
 * The team (`internal`) and the connectors (`connector`) are not affected.
 */

const ONLY_PORTAL_CREATE = 'Un usuario de cliente solo crea requisitos públicos en análisis, sin campos del equipo';
const ONLY_PORTAL_COMMENT = 'Un usuario de cliente solo deja comentarios públicos en requisitos públicos';

/** A value the portal never sends: an empty list, an empty text or `null` count as absent. */
function isSet(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (Array.isArray(value) || typeof value === 'string') {
    return value.length > 0;
  }
  return true;
}

export interface CreationFields {
  state?: RequirementState;
  visibilityLevel?: RequirementVisibilityLevel;
  responsiblePersonIds?: number[] | null;
  tags?: unknown[];
  scope?: string | null;
  technicalSolution?: string | null;
  acceptanceCriteria?: string | null;
}

/** The fields of the team in a creation by a client user, or `null` when it is what the portal does. */
export function rejectTeamFields(callerClass: CallerClass, payload: CreationFields): Reply<never> | null {
  if (callerClass !== 'external') {
    return null;
  }
  const teamOnly = (payload.state !== undefined && payload.state !== RequirementState.Analisis)
    || payload.visibilityLevel === RequirementVisibilityLevel.Internal
    || isSet(payload.responsiblePersonIds)
    || isSet(payload.tags)
    || isSet(payload.scope)
    || isSet(payload.technicalSolution)
    || isSet(payload.acceptanceCriteria);
  return teamOnly ? failure(ErrorCode.ACCESS_DENIED, ONLY_PORTAL_CREATE) : null;
}

/**
 * Subscribers of a creation by a client user without permission on the project, as POR-14 already
 * requires when subscribing afterwards. A subscriber that does not exist keeps its own answer,
 * `user_not_found` (POR-E11), so existence is checked first. Inside the transaction, before writing.
 */
export async function rejectSubscribersWithoutPermission(
  callerClass: CallerClass,
  projectId: number,
  subscriberIds: readonly string[],
  transaction: Transaction
): Promise<Reply<never> | null> {
  if (callerClass !== 'external' || subscriberIds.length === 0) {
    return null;
  }
  const existing = await User.count({ where: { id: [...subscriberIds] }, transaction });
  if (existing !== subscriberIds.length) {
    return failure(ErrorCode.USER_NOT_FOUND, 'User not found');
  }
  const allowed = await UserProjectPermission.count({
    where: { projectId, userId: [...subscriberIds] },
    transaction,
  });
  return allowed === subscriberIds.length
    ? null
    : failure(ErrorCode.NO_PERMISSION, 'User does not have permission for this project');
}

/** A comment by a client user is public, on a public requirement. */
export function rejectNonPublicComment(
  callerClass: CallerClass,
  commentVisibility: VisibilityLevel,
  requirementVisibility: RequirementVisibilityLevel
): Reply<never> | null {
  if (callerClass !== 'external') {
    return null;
  }
  return commentVisibility === VisibilityLevel.Public
    && requirementVisibility === RequirementVisibilityLevel.Public
    ? null
    : failure(ErrorCode.ACCESS_DENIED, ONLY_PORTAL_COMMENT);
}

/** Without visibility, a comment of a client user is public; the team's stays internal. */
export function defaultCommentVisibility(callerClass: CallerClass): VisibilityLevel {
  return callerClass === 'external' ? VisibilityLevel.Public : VisibilityLevel.Internal;
}
