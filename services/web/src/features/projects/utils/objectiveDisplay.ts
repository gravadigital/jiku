import type { Objective, ObjectiveState } from '@/features/objectives/types/objective.types';

/** The task tabs of a project (PRY-13), in this order; it opens in «Activas». */
export const TASK_TABS: readonly { key: ObjectiveState; label: string }[] = [
  { key: 'activo', label: 'Activas' },
  { key: 'backlog', label: 'Backlog' },
  { key: 'en_revision', label: 'En revisión' },
  { key: 'finalizado', label: 'Finalizadas' },
  { key: 'cancelado', label: 'Canceladas' },
];

export const countTasks = (tasks: readonly Objective[], state: ObjectiveState): number =>
  tasks.filter((task) => task.state === state).length;
