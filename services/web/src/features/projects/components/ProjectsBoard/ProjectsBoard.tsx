import React from 'react';
import { getProjects } from '@/features/projects/services/projectsApi';
import { Badge, EmptyState, Priority } from '@/shared/components/ui';
import { addDays, dayIn } from '@/shared/utils/team-time-zone';
import { formatProjectDay, isPastDay } from '../../utils/projectDates';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TO_FAMILY,
  PROJECT_TYPE_LABELS,
  plainDescription,
  projectPriorityLevel,
} from '../../utils/projectHelpers';
import { LinkRowsTable, type LinkRowsColumn } from '../LinkRowsTable';
import styles from './ProjectsBoard.module.scss';
import type { Project, ProjectFilters } from '../../types/project.types';

// proyectos.html fixes the tag, pill and date columns (100/104/92/100px) and leaves the slack to
// the name and the description. Here those widths are a ceiling over the content's own width: a
// wider tag or pill («Investigación») widens its column instead of clipping, and the name, the
// actor and the description shrink with ellipsis.
const COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'name', label: 'Proyecto', track: 'minmax(180px, 1.6fr)' },
  { key: 'client', label: 'Actor', track: 'minmax(64px, 110px)' },
  { key: 'type', label: 'Tipo', track: 'minmax(max-content, 100px)' },
  { key: 'status', label: 'Estado', track: 'minmax(max-content, 104px)' },
  { key: 'priority', label: 'Prioridad', track: 'max-content' },
  { key: 'initDate', label: 'Inicio', track: 'minmax(max-content, 92px)', align: 'end' },
  { key: 'endDate', label: 'Cierre est.', track: 'minmax(max-content, 100px)', align: 'end' },
  { key: 'description', label: 'Descripción', track: 'minmax(64px, 1.2fr)' },
];

/** Whole days between two `YYYY-MM-DD` days. */
function daysBetween(from: string, to: string): number {
  let days = 0;
  let day = from;
  while (day < to && days < 100000) {
    day = addDays(day, 1);
    days += 1;
  }
  return days;
}

function EndDate({ project, timeZone }: { readonly project: Project; readonly timeZone: string }) {
  const label = formatProjectDay(project.endDate, timeZone);
  if (!isPastDay(project.endDate, timeZone)) {
    return <span className={styles.date}>{label}</span>;
  }
  const days = daysBetween(dayIn(new Date(project.endDate), timeZone), dayIn(new Date(), timeZone));
  const detail = `Vencida hace ${days} ${days === 1 ? 'día' : 'días'}`;
  return (
    <span className={styles.overdue} title={detail}>
      <i className={styles.overdueDot} aria-hidden="true" />
      {label}
      <span className={styles.srOnly}>, {detail.toLowerCase()}</span>
    </span>
  );
}

interface ProjectsBoardProps {
  readonly filters: ProjectFilters;
  /** «zona horaria del equipo» (requirement 708): the days of the dates and «today». */
  readonly timeZone: string;
}

/**
 * The table of «Proyectos» (PRY-01): one row per project, the whole row opens its detail. The
 * estimated close goes red once it passed. Without results, PRY-02.
 */
export async function ProjectsBoard({ filters, timeZone }: ProjectsBoardProps) {
  const projects = await getProjects(filters);
  const hasActiveFilters = Boolean(
    filters.search || filters.type || (filters.state && filters.state !== 'activo')
  );

  if (projects.length === 0) {
    return (
      <EmptyState
        variant={hasActiveFilters ? 'filtered' : 'list'}
        message={
          hasActiveFilters
            ? 'No hay proyectos que coincidan con estos filtros.'
            : 'Todavía no hay proyectos.'
        }
        action={hasActiveFilters ? undefined : { children: 'Nuevo proyecto', href: '/projects/new' }}
      />
    );
  }

  return (
    <section className={styles.card} aria-label="Listado de proyectos">
      <LinkRowsTable
        ariaLabel="Proyectos"
        density="list"
        columns={COLUMNS}
        rows={projects.map((project) => ({
          key: project.id ?? project.code,
          href: `/projects/${project.id}`,
          cells: {
            name: (
              <>
                <span className={styles.name}>{project.name}</span>{' '}
                <span className={styles.code}>{project.code}</span>
              </>
            ),
            client: project.client?.name ?? <span className={styles.muted}>—</span>,
            type: <Badge variant="tag" label={PROJECT_TYPE_LABELS[project.type] ?? project.type} />,
            status: (
              <Badge
                variant="state"
                size="sm"
                family={PROJECT_STATUS_TO_FAMILY[project.status]}
                label={PROJECT_STATUS_LABELS[project.status] ?? project.status}
              />
            ),
            priority: (
              <Priority level={projectPriorityLevel(project.priority)} label={String(project.priority ?? 0)} />
            ),
            initDate: <span className={styles.date}>{formatProjectDay(project.initDate, timeZone)}</span>,
            endDate: <EndDate project={project} timeZone={timeZone} />,
            description: <span className={styles.muted}>{plainDescription(project.description)}</span>,
          },
        }))}
      />
      <div className={styles.foot}>
        <span className={styles.total}>
          <b className={styles.figure}>{projects.length}</b>{' '}
          {projects.length === 1 ? 'proyecto' : 'proyectos'}
        </span>
      </div>
    </section>
  );
}
