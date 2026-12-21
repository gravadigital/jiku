'use client';

import React, { useState } from 'react';
import { useObjectives } from '@/features/objectives/hooks/useObjectives';
import { Avatar, ButtonLink, Loader, Pagination, Tabs } from '@/shared/components/ui';
import { TASK_TABS, countTasks } from '../../utils/objectiveDisplay';
import { formatProjectDay } from '../../utils/projectDates';
import { LinkRowsTable, type LinkRowsColumn } from '../LinkRowsTable';
import styles from '../ProjectRequirementsSection/ProjectRequirementsSection.module.scss';
import type { Objective, ObjectiveState } from '@/features/objectives/types/objective.types';

interface ProjectObjectivesSectionProps {
  readonly projectId: number;
  /** «zona horaria del equipo»: the day each task was created (requirement 708). */
  readonly timeZone: string;
}

const PAGE_SIZE = 5;

// `.tbl.compact` with `table-layout: fixed` (proyectos-detalle.html): four equal columns.
const COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'id', label: 'ID', track: 'minmax(0, 1fr)' },
  { key: 'title', label: 'Título', track: 'minmax(0, 1fr)' },
  { key: 'responsible', label: 'Responsable', track: 'minmax(0, 1fr)' },
  { key: 'createdAt', label: 'Creación', track: 'minmax(0, 1fr)', align: 'end' },
];

function Responsible({ persons }: { readonly persons: Objective['persons'] }) {
  if (!persons || persons.length === 0) return <span className={styles.muted}>Sin asignar</span>;
  const names = persons.map((person) => `${person.firstName} ${person.lastName}`.trim());
  return (
    <span className={styles.who} title={names.length > 1 ? names.join(', ') : undefined}>
      <Avatar name={names[0]} nameVisible extraCount={names.length - 1} />
      <span className={styles.whoName}>{names[0]}</span>
    </span>
  );
}

/**
 * «Tareas» of a project (PRY-13): a tab per state with its count, opening in «Activas», 5 per page,
 * and «Nueva tarea» in the project.
 */
export function ProjectObjectivesSection({ projectId, timeZone }: ProjectObjectivesSectionProps) {
  const [tab, setTab] = useState<ObjectiveState>('activo');
  const [currentPage, setCurrentPage] = useState(1);
  const { data: tasks = [], isLoading } = useObjectives({ filters: { projectId } });

  const visible = tasks.filter((task) => task.state === tab);
  const page = Math.min(currentPage, Math.max(1, Math.ceil(visible.length / PAGE_SIZE)));
  const shown = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tabLabel = TASK_TABS.find((item) => item.key === tab)?.label ?? '';

  return (
    <section className={styles.card} aria-labelledby="project-tasks-title">
      <div className={styles.head}>
        <h2 id="project-tasks-title" className={styles.cardTitle}>
          Tareas
        </h2>
        <ButtonLink href={`/objectives/new?projectId=${projectId}`} variant="tertiary" size="sm" iconName="plus">
          Nueva tarea
        </ButtonLink>
      </div>
      <div className={styles.tabs}>
        <Tabs
          tabs={TASK_TABS.map((item) => ({ key: item.key, label: item.label, count: countTasks(tasks, item.key) }))}
          activeKey={tab}
          onChange={(key) => {
            setTab(key as ObjectiveState);
            setCurrentPage(1);
          }}
        />
      </div>
      {isLoading ? (
        <div className={styles.empty}>
          <Loader variant="inline" />
        </div>
      ) : shown.length === 0 ? (
        <p className={styles.empty}>No se encontraron tareas</p>
      ) : (
        <LinkRowsTable
          ariaLabel="Tareas del proyecto"
          columns={COLUMNS}
          density="table"
          rows={shown.map((task) => ({
            key: task.id ?? task.title,
            href: `/objectives/${task.id}`,
            cells: {
              id: <span className={styles.id}>{task.id}</span>,
              title: <span className={styles.title}>{task.title}</span>,
              responsible: <Responsible persons={task.persons} />,
              createdAt: <span className={styles.num}>{formatProjectDay(task.createdAt, timeZone)}</span>,
            },
          }))}
        />
      )}
      {/* The `.tbl-foot` only when there is more than one page, as in proyectos-detalle.html. */}
      {visible.length > PAGE_SIZE && (
        <div className={styles.foot}>
          <span>
            {shown.length} de {visible.length} {tabLabel.toLowerCase()}
          </span>
          <Pagination totalItems={visible.length} limit={PAGE_SIZE} currentPage={page} onPageChange={setCurrentPage} />
        </div>
      )}
    </section>
  );
}
