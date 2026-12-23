'use client';

import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ListFooter, RowFilter, useListing } from '@/features/requirements/components/WorkKit';
import { Badge, EmptyState, Loader, Priority } from '@/shared/components/ui';
import { apiFilters, change, clearAll, hasFilters, PAGE_SIZES } from '@/shared/utils/listingState';
import { countProjects, getProjects } from '../../services/projectsApi';
import { daysSince, formatProjectDay, isPastDay } from '../../utils/projectDates';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TO_FAMILY,
  PROJECT_TYPE_LABELS,
  plainDescription,
  projectPriorityLevel,
} from '../../utils/projectHelpers';
import { PROJECT_LISTING } from '../../utils/projectListing';
import { LinkRowsTable, type LinkRowsColumn } from '../LinkRowsTable';
import styles from './ProjectsBoard.module.scss';
import type { Project } from '../../types/project.types';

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

function EndDate({ project, timeZone }: { readonly project: Project; readonly timeZone: string }) {
  const label = formatProjectDay(project.endDate);
  if (!isPastDay(project.endDate, timeZone)) {
    return <span className={styles.date}>{label}</span>;
  }
  const days = daysSince(project.endDate, timeZone);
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
  /** The «zona horaria del equipo» (DEC-31): today, for the overdue estimated close. */
  readonly timeZone: string;
}

/**
 * The table of «Proyectos» (PRY-01): one row per project, the whole row opens its detail and the
 * actor filters the listing by it (LIS-10). The estimated close goes red once it passed. Pages
 * come from the api (PRY-03, PRY-04, DEC-47); without results, PRY-02.
 */
export function ProjectsBoard({ timeZone }: ProjectsBoardProps) {
  const { state, go, me } = useListing(PROJECT_LISTING);
  const filters = apiFilters(state, PROJECT_LISTING);
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects', 'list', filters, state.sort, state.page, state.limit],
    queryFn: () =>
      getProjects({ ...filters, sort: state.sort, page: state.page, limit: state.limit }),
  });
  const { data: total } = useQuery({
    queryKey: ['projects', 'total', filters],
    queryFn: () => countProjects(filters),
  });

  // A page that no longer exists (an old link) shows the last one (LIS-09).
  const lastPage = total === undefined ? null : Math.max(1, Math.ceil(total / state.limit));
  useEffect(() => {
    if (lastPage !== null && state.page > lastPage) go({ ...state, page: lastPage }, true);
  }, [lastPage, state, go]);

  const filtered = hasFilters(state, PROJECT_LISTING) || Boolean(state.search);

  let body: React.ReactNode;
  if (isLoading) {
    body = <Loader label="Cargando..." />;
  } else if (projects.length === 0) {
    body = filtered ? (
      <EmptyState
        variant="filtered"
        message="Ningún proyecto coincide"
        exit={{
          label: 'Limpiar filtros y búsqueda',
          onClick: () => go((current) => clearAll(current, PROJECT_LISTING, me.id)),
        }}
      />
    ) : (
      <EmptyState
        variant="list"
        message="Todavía no hay proyectos."
        action={{ children: 'Nuevo proyecto', href: '/projects/new' }}
      />
    );
  } else {
    body = (
      <LinkRowsTable
        ariaLabel="Proyectos"
        density="list"
        stretched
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
            client: project.client ? (
              <RowFilter
                title={`Filtrar por ${project.client.name}`}
                onClick={() =>
                  go((current) => change(current, { key: String(project.client?.id) }))
                }
              >
                {project.client.name}
              </RowFilter>
            ) : (
              <span className={styles.muted}>—</span>
            ),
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
              <Priority
                level={projectPriorityLevel(project.priority)}
                label={String(project.priority ?? 0)}
              />
            ),
            initDate: <span className={styles.date}>{formatProjectDay(project.initDate)}</span>,
            endDate: <EndDate project={project} timeZone={timeZone} />,
            description: (
              <span className={styles.muted}>{plainDescription(project.description)}</span>
            ),
          },
        }))}
      />
    );
  }

  return (
    <section className={styles.card} aria-label="Listado de proyectos">
      {body}
      <ListFooter
        total={total ?? 0}
        page={state.page}
        limit={state.limit}
        noun="proyectos"
        pageSizeOptions={PAGE_SIZES}
        onPageChange={(page) => go((current) => ({ ...current, page }))}
        onPageSizeChange={(size) => go((current) => change(current, { limit: size }))}
      />
    </section>
  );
}
