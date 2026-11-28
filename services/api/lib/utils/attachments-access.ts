import { AttachmentEntityType, Objective, Person, PersonObjective, Requirement, RequirementActivity, RequirementVisibilityLevel, UserProjectPermission, VisibilityLevel } from '@jiku/models';

export async function canUserAccessEntity(
  userId: string,
  userRoles: string[],
  entityType: string,
  entityId: number
): Promise<boolean> {
  if (entityType === AttachmentEntityType.Objective) {
    return canUserAccessObjective(userId, userRoles, entityId);
  }

  // For project: only restrict external-users
  if (!userRoles.includes('external-user')) {
    return true;
  }

  return hasProjectPermission(userId, entityType, entityId);
}

/**
 * Whether the user may read the attachments of an entity: list, get, preview and download.
 *
 * Team members (`admin`, `user`) read everything (ARC-20). A client user (`external-user`,
 * alone or with other roles) reaches only what the portal shows it (#628, ARC-21, DEC-17,
 * GAR-35): the project, a `public` requirement or a `public` comment of a `public` requirement,
 * in a project it has permission on. Every other link type — tasks, task comments, the legacy
 * and draft types, a link with no entity — is refused, with the same 403 as a project without
 * permission (DEC-19).
 */
export async function canUserViewEntity(
  userId: string,
  userRoles: string[],
  entityType: string,
  entityId: number | null
): Promise<boolean> {
  if (!userRoles.includes('external-user')) {
    return true;
  }

  if (entityId === null) {
    return false;
  }

  const projectId = await readableEntityProject(entityType, entityId);
  if (projectId === null) {
    return false;
  }

  const permission = await UserProjectPermission.findOne({ where: { userId, projectId } });
  return permission !== null;
}

/**
 * The project of an entity whose attachments a client user may read, or `null` when it may not:
 * the entity does not exist, is not `public`, or is not one of the three readable types.
 */
async function readableEntityProject(entityType: string, entityId: number): Promise<number | null> {
  if (entityType === AttachmentEntityType.Project) {
    return entityId;
  }

  if (entityType === AttachmentEntityType.Requirement) {
    return publicRequirementProject(entityId);
  }

  if (entityType === AttachmentEntityType.RequirementComment) {
    const comment = await RequirementActivity.findByPk(entityId, {
      attributes: ['requirementId', 'visibilityLevel'],
    });
    if (!comment || comment.visibilityLevel !== VisibilityLevel.Public) {
      return null;
    }
    return publicRequirementProject(comment.requirementId);
  }

  return null;
}

async function publicRequirementProject(requirementId: number): Promise<number | null> {
  const requirement = await Requirement.findByPk(requirementId, {
    attributes: ['projectId', 'visibilityLevel'],
  });
  if (!requirement || requirement.visibilityLevel !== RequirementVisibilityLevel.Public) {
    return null;
  }
  return requirement.projectId;
}

async function canUserAccessObjective(
  userId: string,
  userRoles: string[],
  objectiveId: number
): Promise<boolean> {
  if (userRoles.includes('admin')) {
    return true;
  }

  const objective = await Objective.findByPk(objectiveId, { attributes: ['id', 'createdBy', 'projectId'] });
  if (!objective) return false;

  // Internal users (non external-user) can access any objective in a project they belong to
  if (!userRoles.includes('external-user')) {
    const permission = await UserProjectPermission.findOne({
      where: { userId, projectId: objective.projectId }
    });
    if (permission) return true;

    if (objective.createdBy === userId) return true;

    const person = await Person.findOne({ where: { userId }, attributes: ['id'] });
    if (!person) return false;

    const assignment = await PersonObjective.findOne({
      where: { personId: person.id, objectiveId }
    });
    return assignment !== null;
  }

  // External-users must have explicit project permission
  const permission = await UserProjectPermission.findOne({
    where: { userId, projectId: objective.projectId }
  });
  if (!permission) return false;

  if (objective.createdBy === userId) return true;

  const person = await Person.findOne({ where: { userId }, attributes: ['id'] });
  if (!person) return false;

  const assignment = await PersonObjective.findOne({
    where: { personId: person.id, objectiveId }
  });
  return assignment !== null;
}

async function hasProjectPermission(
  userId: string,
  entityType: string,
  entityId: number
): Promise<boolean> {
  let projectId: number | null = null;

  if (entityType === AttachmentEntityType.Project) {
    projectId = entityId;
  } else if (entityType === AttachmentEntityType.Stage) {
    // El concepto de etapa se eliminó: la tabla ya no existe. Los adjuntos históricos
    // con este entityType quedan sin proyecto que verificar, así que no se autorizan.
    return false;
  } else if (entityType === AttachmentEntityType.Requirement) {
    const requirement = await Requirement.findByPk(entityId, { attributes: ['projectId'] });
    if (!requirement) return false;
    projectId = requirement.projectId;
  } else if (entityType === AttachmentEntityType.CommentDraft) {
    const requirement = await Requirement.findByPk(entityId, { attributes: ['projectId'] });
    if (requirement) {
      projectId = requirement.projectId;
    } else {
      const objective = await Objective.findByPk(entityId, { attributes: ['projectId'] });
      if (!objective) return false;
      projectId = (objective as any).projectId;
    }
  }

  if (!projectId) return false;

  const permission = await UserProjectPermission.findOne({
    where: { userId, projectId }
  });

  return permission !== null;
}
