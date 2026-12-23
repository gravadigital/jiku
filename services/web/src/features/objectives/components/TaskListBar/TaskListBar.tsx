'use client';
import React from 'react';
import { usePersons } from '@/features/auth';
import { useProject } from '@/features/projects/hooks/useProject';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { ListingBar, useListing } from '@/features/requirements/components/WorkKit';
import { countObjectives, getObjectivesCounts } from '../../services/objectivesApi';
import {
  personName,
  TASK_AREA_OPTIONS,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
} from '../../utils/taskDisplay';
import { TASK_FINISH_OPTIONS, TASK_LISTING, TASK_SORT_OPTIONS } from '../../utils/taskListing';

const STATE_OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));

const GROUPS = [
  { key: 'state', label: 'Estado', options: STATE_OPTIONS },
  { key: 'area', label: 'Área', options: TASK_AREA_OPTIONS },
  { key: 'finish', label: 'Finalización', options: TASK_FINISH_OPTIONS },
];

/**
 * The bar of «Tareas» (TAR-21, block LIS): quick filters Activas (default), Asignadas a mí,
 * Vencidas and En revisión; the project as key filter; the search by title, ID or project; the
 * panel Estado, Área, Finalización and Responsable; and the four orders.
 */
export function TaskListBar() {
  const { state } = useListing(TASK_LISTING);
  const { data: projects = [] } = useProjects({
    filters: { sort: 'name', state: 'activo,analisis' },
  });
  const { data: persons = [] } = usePersons();
  const keyId = Number(state.key) || 0;
  const keyKnown = projects.some((project) => String(project.id) === state.key);
  const { data: keyProject } = useProject({ id: keyId, enabled: keyId > 0 && !keyKnown });

  return (
    <ListingBar
      config={TASK_LISTING}
      queryKey="objectives"
      fetchCounts={getObjectivesCounts}
      fetchCount={countObjectives}
      keyFilter={{
        label: 'Proyecto',
        placeholder: 'Proyecto: escribí para buscar',
        options: projects.map((project) => ({
          value: String(project.id ?? ''),
          label: project.name,
        })),
        chosenLabel: keyProject?.name,
        icon: 'projects',
      }}
      search={{ label: 'Buscar tarea', placeholder: 'Buscar por nombre, ID o proyecto' }}
      groups={GROUPS}
      persons={persons.map((person) => ({
        value: String(person.id ?? ''),
        label: personName(person),
      }))}
      sortOptions={TASK_SORT_OPTIONS}
    />
  );
}
