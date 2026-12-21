import React from 'react';
import Link from 'next/link';
import { Who } from '@/features/requirements/components/WorkKit';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Badge, EmptyState, Priority, Table } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { getObjectives, getObjectivesCount } from '../../services/objectivesApi';
import { getAreaLabel } from '../../utils/objectiveHelpers';
import {
  formatTaskMinutes,
  leaderFirst,
  personName,
  taskFinishInfo,
  taskPriorityLevel,
  taskPriorityName,
} from '../../utils/taskDisplay';
import { TaskListFooter } from '../TaskListBar/TaskListBar';
import { TaskStateSelect } from '../TaskStateSelect/TaskStateSelect';
import styles from './ObjectivesTable.module.scss';
import type { Objective, ObjectiveFilters } from '../../types/objective.types';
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
 * The «Tareas» table (requirement 134, TAR-21): ID, task, project, area, state (changed in
 * place), priority, responsable (the leader, «+N» for the rest), hours and estimated close, red
 * with a dot when overdue in the team time zone (TAR-32).
 */
export async function ObjectivesTable({ filters }: { readonly filters: ObjectiveFilters }) {
  const [total, objectives] = await Promise.all([
    getObjectivesCount(filters),
    getObjectives(filters),
  ]);
  // TAR-32 (requirement 708): a server component, so it reads the team time zone itself.
  const timeZone = teamTimeZone();

  const rows: TableRow[] = objectives.map((objective) => ({
    id: objective.id,
    title: (
      <Link href={`/objectives/${objective.id}`} className={styles.titleLink}>
        {objective.title}
      </Link>
    ),
    project: <span className={styles.cellText}>{objective.project?.name ?? ''}</span>,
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
        ariaLabel="Tabla de tareas"
        emptyState={
          <EmptyState variant="filtered" message="No hay tareas que coincidan con estos filtros." />
        }
      />
      <TaskListFooter
        total={total}
        page={Number(filters.page) || 1}
        limit={Number(filters.limit) || 20}
      />
    </div>
  );
}
