'use client';

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRequirements } from '@/features/requirements/hooks/useRequirements';
import { getTypeLabel, PRIORITY_LABELS } from '@/features/requirements/utils/requirementHelpers';
import { Avatar, Badge, ButtonLink, Loader, Pagination, Priority, Tabs } from '@/shared/components/ui';
import { useProjectRequirementCounts } from '../../hooks/useProjectRequirementCounts';
import {
  OPEN_STATES,
  PRIORITY_LEVEL,
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  responsibleName,
} from '../../utils/requirementDisplay';
import { LinkRowsTable, type LinkRowsColumn } from '../LinkRowsTable';
import styles from './ProjectRequirementsSection.module.scss';
import type { Requirement } from '@/features/requirements/types/requirement.types';

interface ProjectRequirementsSectionProps {
  readonly projectId: number;
}

type RequirementsTab = 'open' | 'resuelto' | 'cancelado' | 'all';

const TAB_STATE: Record<RequirementsTab, string | undefined> = {
  open: OPEN_STATES.join(','),
  resuelto: 'resuelto',
  cancelado: 'cancelado',
  all: undefined,
};

const TAB_LABEL: Record<RequirementsTab, string> = {
  open: 'Abiertos',
  resuelto: 'Resueltos',
  cancelado: 'Cancelados',
  all: 'Todos',
};

const PAGE_SIZE = 5;

// `.tbl.compact` of proyectos-detalle.html. The reference splits six equal columns, which clips a
// long state pill («Planificación») or tag («Funcionalidad»): pills, tags and the priority take their
// own width and the title and the responsible share what is left, with ellipsis.
const COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'id', label: 'ID', track: 'max-content' },
  { key: 'title', label: 'Título', track: 'minmax(64px, 1fr)' },
  { key: 'state', label: 'Estado', track: 'max-content' },
  { key: 'type', label: 'Tipo', track: 'max-content' },
  { key: 'priority', label: 'Prioridad', track: 'max-content' },
  { key: 'responsible', label: 'Responsable', track: 'minmax(24px, 1fr)' },
];

function rowOf(requirement: Requirement) {
  const responsible = responsibleName(requirement.responsiblePeople);
  return {
    key: requirement.id,
    href: `/requirements/${requirement.id}`,
    cells: {
      id: <span className={styles.id}>{requirement.id}</span>,
      title: <span className={styles.title}>{requirement.title}</span>,
      state: (
        <Badge
          variant="state"
          size="sm"
          family={REQUIREMENT_STATE_FAMILY[requirement.state]}
          label={REQUIREMENT_STATE_LABELS[requirement.state] ?? requirement.state}
        />
      ),
      type: <Badge variant="tag" label={getTypeLabel(requirement.type)} />,
      priority: (
        <Priority
          level={PRIORITY_LEVEL[requirement.priority] ?? 'sin_prioridad'}
          label={PRIORITY_LABELS[requirement.priority] ?? requirement.priority}
        />
      ),
      responsible: responsible ? (
        <span className={styles.who}>
          <Avatar name={responsible} nameVisible />
          <span className={styles.whoName}>{responsible}</span>
        </span>
      ) : (
        <span className={styles.muted}>Sin asignar</span>
      ),
    },
  };
}

/**
 * «Requisitos» of a project (PRY-13): «Abiertos» (`analisis` to `revision`), «Resueltos»,
 * «Cancelados» and «Todos» with their counts, 5 per page, and «Ver en Requisitos» filtered by it.
 */
export function ProjectRequirementsSection({ projectId }: ProjectRequirementsSectionProps) {
  const [tab, setTab] = useState<RequirementsTab>('open');
  const [currentPage, setCurrentPage] = useState(1);
  const queryClient = useQueryClient();
  const counts = useProjectRequirementCounts(projectId);

  const tabCount: Record<RequirementsTab, number> = {
    open: counts.open,
    resuelto: counts.byState.resuelto,
    cancelado: counts.byState.cancelado,
    all: counts.total,
  };
  const activeCount = tabCount[tab];
  const totalPages = Math.max(1, Math.ceil(activeCount / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);

  const { data: requirements = [], isLoading } = useRequirements({
    filters: { projectId, state: TAB_STATE[tab], page, limit: PAGE_SIZE },
  });

  return (
    <section className={styles.card} aria-labelledby="project-requirements-title">
      <div className={styles.head}>
        <h2 id="project-requirements-title" className={styles.cardTitle}>
          Requisitos
        </h2>
        <ButtonLink
          href={`/requirements?projectId=${projectId}`}
          variant="ghost"
          size="sm"
        >
          Ver en Requisitos
        </ButtonLink>
      </div>
      <div>
        <Tabs
          variant="card"
          tabs={(Object.keys(TAB_LABEL) as RequirementsTab[]).map((key) => ({
            key,
            label: TAB_LABEL[key],
            count: tabCount[key],
          }))}
          activeKey={tab}
          onChange={(key) => {
            setTab(key as RequirementsTab);
            setCurrentPage(1);
            void queryClient.invalidateQueries({ queryKey: ['requirements-count'] });
          }}
        />
      </div>
      {isLoading ? (
        <div className={styles.empty}>
          <Loader variant="inline" />
        </div>
      ) : requirements.length === 0 ? (
        <p className={styles.empty}>No se encontraron requisitos</p>
      ) : (
        <LinkRowsTable
          ariaLabel="Requisitos del proyecto"
          columns={COLUMNS}
          rows={requirements.map(rowOf)}
          density="table"
        />
      )}
      {/* The `.tbl-foot` only when there is more than one page, as in proyectos-detalle.html. */}
      {activeCount > PAGE_SIZE && (
        <div className={styles.foot}>
          <span>
            {requirements.length} de {activeCount} {TAB_LABEL[tab].toLowerCase()}
          </span>
          <Pagination
            totalItems={activeCount}
            limit={PAGE_SIZE}
            currentPage={page}
            onPageChange={setCurrentPage}
          />
        </div>
      )}
    </section>
  );
}
