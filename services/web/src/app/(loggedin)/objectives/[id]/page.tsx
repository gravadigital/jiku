import React from 'react';
import { notFound } from 'next/navigation';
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
  // Not a task id (the removed «/objectives/by-project», say): an address that does not exist (ACC-21).
  if (!/^\d+$/.test(id) || Number(id) > 2147483647) notFound();
  const objectiveId = Number(id);
  const objective = await getObjectiveById(objectiveId);

  return (
    <TaskDetail objectiveId={objectiveId} initialObjective={objective} timeZone={teamTimeZone()} />
  );
}
