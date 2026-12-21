import React from 'react';
import { getObjectiveById, TaskDetail } from '@/features/objectives';
import { teamTimeZone } from '@/lib/team-time-zone';

/**
 * The detail of a task (requirement 134, TAR-33): the crumbs Tareas / {proyecto} / #id replace
 * the old «Volver» to the removed «Tareas por proyecto».
 */
export default async function ObjectiveDetail({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const objectiveId = Number(id);
  const objective = await getObjectiveById(objectiveId);

  return (
    <TaskDetail objectiveId={objectiveId} initialObjective={objective} timeZone={teamTimeZone()} />
  );
}
