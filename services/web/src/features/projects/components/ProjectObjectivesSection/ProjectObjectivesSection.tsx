'use client';

import React, { useState } from 'react';
import { useObjectives } from '@/features/objectives/hooks/useObjectives';
import { Avatar, ButtonLink, Loader, Pagination, Tabs } from '@/shared/components/ui';
import { calendarDayIn } from '@/shared/utils/team-time-zone';
import { TASK_TABS, countTasks } from '../../utils/objectiveDisplay';
import { LinkRowsTable, type LinkRowsColumn } from '../LinkRowsTable';
import styles from '../ProjectRequirementsSection/ProjectRequirementsSection.module.scss';
import type { Objective, ObjectiveState } from '@/features/objectives/types/objective.types';

interface ProjectObjectivesSectionProps {
  readonly projectId: number;
  /** «zona horaria del equipo»: the day each task was created (requirement 708). */
  readonly timeZone: string;
}

const PAGE_SIZE = 5;

const pad = (value: number) => String(value).padStart(2, '0');

/** The day a task was created (an instant), `dd/mm/aaaa` in the team time zone; `—` without one. */
function formatCreatedDay(value: string | Date | null | undefined, timeZone: string): string {
  if (!value) return '—';
  const instant = value instanceof Date ? value : new Date(value);
  if (isNaN(instant.getTime())) return '—';
  const { year, month, day } = calendarDayIn(instant, timeZone);
  return `${pad(day)}/${pad(month)}/${year}`;
}

// `.tbl.compact` of proyectos-detalle.html: the id and the date take their width, the title and the
// responsible share the rest with ellipsis.
const COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'id', label: 'ID', track: 'max-content' },
  { key: 'title', label: 'Título', track: 'minmax(64px, 1fr)' },
  { key: 'responsible', label: 'Responsable', track: 'minmax(24px, 1fr)' },
  { key: 'createdAt', label: 'Creación', track: 'max-content', align: 'end' },
];

function Responsible({ persons }: { readonly persons: Objective['persons'] }) {
  if (!persons || persons.length === 0) return <span className={styles.muted}>Sin asignar</span>;
  const names = persons.map((person) => `${person.firstName} ${person.lastName}`.trim());
  const extra = names.length - 1;
  // `.who`: avatar, name, then `+N` in mono muted (requisitos.html), with the count in words.
  return (
    <span className={styles.who} title={extra > 0 ? names.join(', ') : undefined}>
      <Avatar name={names[0]} nameVisible />
      <span className={styles.whoName}>{names[0]}</span>
      {extra > 0 && (
        <>
          <span className={styles.extra} aria-hidden="true">
            +{extra}
          </span>
          <span className={styles.srOnly}>
            y {extra} responsable{extra === 1 ? '' : 's'} más
          </span>
        </>
      )}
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
      <div>
        <Tabs
          variant="card"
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
              createdAt: <span className={styles.num}>{formatCreatedDay(task.createdAt, timeZone)}</span>,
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
