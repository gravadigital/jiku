'use client';

import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ListFooter, useListing, RowFilter, Who } from '@/features/requirements/components/WorkKit';
import { Badge, EmptyState, Priority, Table } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { apiFilters, change, clearAll, hasFilters, PAGE_SIZES } from '@/shared/utils/listingState';
import { useObjectives } from '../../hooks/useObjectives';
import { countObjectives } from '../../services/objectivesApi';
import { getAreaLabel } from '../../utils/objectiveHelpers';
import {
  formatTaskMinutes,
  leaderFirst,
  personName,
  taskFinishInfo,
  taskPriorityLevel,
  taskPriorityName,
} from '../../utils/taskDisplay';
import { TASK_LISTING } from '../../utils/taskListing';
import { TaskStateSelect } from '../TaskStateSelect/TaskStateSelect';
import styles from './ObjectivesTable.module.scss';
import type { Objective } from '../../types/objective.types';
import type { TableColumn, TableRow } from '@/shared/components/ui/Table';

const COLUMNS: readonly TableColumn[] = [
  // Widths include the cell padding (border-box below), close to tareas.html's grid. The table
  // is laid out fixed: the pills and tags keep their column and Tarea, Proyecto and Responsable
  // share the rest, cutting with «…» (1200 wide included).
  { key: 'id', label: 'ID', id: true, width: '64px' },
  { key: 'title', label: 'Tarea', primary: true },
  { key: 'project', label: 'Proyecto', width: '11%' },
  { key: 'area', label: 'Área', width: '112px' },
  { key: 'state', label: 'Estado', width: '120px' },
  { key: 'priority', label: 'Prioridad', width: '104px' },
  { key: 'responsible', label: 'Responsable', width: '11%' },
  { key: 'hours', label: 'Horas', numeric: true, width: '72px' },
  { key: 'finish', label: 'Finalización', width: '116px' },
];

function Responsible({ objective }: { readonly objective: Objective }) {
  const persons = leaderFirst(objective.persons ?? []);
  if (persons.length === 0) return <span className={styles.muted}>Sin responsable</span>;
  return (
    <span className={styles.whoCell}>
      <Who
        name={personName(persons[0])}
        extra={persons.length - 1}
        title={persons.map(personName).join(', ')}
      />
    </span>
  );
}

function Finish({
  objective,
  timeZone,
}: {
  readonly objective: Objective;
  readonly timeZone: string;
}) {
  const info = taskFinishInfo(objective.state, objective.estimatedFinishDate, timeZone);
  if (!info.label) {
    return (
      <span className={styles.noFinish}>
        <i className={styles.dot} aria-hidden="true" />
        No definida
      </span>
    );
  }
  return (
    <span
      className={cn(styles.finish, { [styles.overdue]: info.overdue })}
      title={info.title || undefined}
    >
      <i className={styles.dot} aria-hidden="true" />
      {info.label}
    </span>
  );
}

/**
 * The «Tareas» table (requirement 134, TAR-21): ID, task, project (which filters by it, LIS-10),
 * area, state (changed in place), priority, responsable (the leader, «+N» for the rest), hours
 * and estimated close, red with a dot when overdue in the team time zone (TAR-32), and the foot
 * with the server's pages (LIS-09). `timeZone` is the team's, read by the page on the server.
 */
export function ObjectivesTable({ timeZone }: { readonly timeZone: string }) {
  const { state, go, me } = useListing(TASK_LISTING);
  const filters = apiFilters(state, TASK_LISTING);
  const { data: objectives = [], isLoading } = useObjectives({
    filters: { ...filters, sort: state.sort, page: state.page, limit: state.limit },
  });
  const { data: total } = useQuery({
    queryKey: ['objectives', 'total', filters],
    queryFn: () => countObjectives(filters),
  });

  // A page that no longer exists (an old link) shows the last one (LIS-09).
  const lastPage = total === undefined ? null : Math.max(1, Math.ceil(total / state.limit));
  useEffect(() => {
    if (lastPage !== null && state.page > lastPage) go({ ...state, page: lastPage }, true);
  }, [lastPage, state, go]);

  const filtered = hasFilters(state, TASK_LISTING) || Boolean(state.search);

  const rows: TableRow[] = objectives.map((objective) => ({
    id: objective.id,
    title: (
      <Link href={`/objectives/${objective.id}`} className={styles.titleLink}>
        {objective.title}
      </Link>
    ),
    project: objective.project ? (
      <RowFilter
        title={`Filtrar por ${objective.project.name}`}
        onClick={() =>
          go((current) =>
            change(current, { key: String(objective.project?.id ?? objective.projectId) })
          )
        }
      >
        {objective.project.name}
      </RowFilter>
    ) : (
      ''
    ),
    area: <Badge variant="tag" label={getAreaLabel(objective.area)} />,
    state: <TaskStateSelect objective={objective} />,
    priority: (
      <Priority
        level={taskPriorityLevel(objective.priority)}
        label={taskPriorityName(objective.priority)}
      />
    ),
    responsible: <Responsible objective={objective} />,
    hours: formatTaskMinutes(objective.workedMinutes ?? 0),
    finish: <Finish objective={objective} timeZone={timeZone} />,
  }));

  return (
    <div className={styles.card}>
      <Table
        variant="light"
        columns={COLUMNS}
        rows={rows}
        loading={isLoading}
        ariaLabel="Tabla de tareas"
        emptyState={
          filtered ? (
            <EmptyState
              variant="filtered"
              message="Ninguna tarea coincide"
              exit={{
                label: 'Limpiar filtros y búsqueda',
                onClick: () => go((current) => clearAll(current, TASK_LISTING, me.id)),
              }}
            />
          ) : (
            <EmptyState variant="list" message="Todavía no hay tareas." />
          )
        }
      />
      <ListFooter
        total={total ?? 0}
        page={state.page}
        limit={state.limit}
        noun="tareas"
        pageSizeOptions={PAGE_SIZES}
        onPageChange={(page) => go((current) => ({ ...current, page }))}
        onPageSizeChange={(size) => go((current) => change(current, { limit: size }))}
      />
    </div>
  );
}
