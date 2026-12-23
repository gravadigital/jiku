'use client';

import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePersons } from '@/features/auth';
import { useClient } from '@/features/clients/hooks/useClient';
import { useProject } from '@/features/projects/hooks/useProject';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Badge, EmptyState, Priority, Table } from '@/shared/components/ui';
import { labelFromDate } from '@/shared/utils/dateFormatter';
import { formatMinutes } from '@/shared/utils/format-minutes';
import { apiFilters, change, clearAll, hasFilters, PAGE_SIZES } from '@/shared/utils/listingState';
import { useRequirements } from '../../hooks/useRequirements';
import { getRequirementsCount, getRequirementsCounts } from '../../services/requirementsApi';
import {
  REQUIREMENT_PRIORITY_LABELS,
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  REQUIREMENT_STATE_ORDER,
  responsibleSummary,
} from '../../utils/requirementDisplay';
import { getTypeLabel } from '../../utils/requirementHelpers';
import {
  REQUIREMENT_LISTING,
  REQUIREMENT_PRIORITY_OPTIONS,
  REQUIREMENT_SORT_OPTIONS,
  REQUIREMENT_TYPE_OPTIONS,
} from '../../utils/requirementListing';
import { ListFooter, ListingBar, useListing, RowFilter, Who } from '../WorkKit';
import styles from './RequirementList.module.scss';
import type { Requirement } from '../../types/requirement.types';
import type { TableColumn, TableRow } from '@/shared/components/ui/Table';

// The columns of the design (requirement 134) plus «Hs. Trab.» and «Creación», kept. Widths
// include the cell padding; the table is laid out fixed, so the pills and tags keep their
// column and Título, Proyecto and Responsable share the rest, cutting with «…» (1200 wide too).
const COLUMNS: readonly TableColumn[] = [
  { key: 'id', label: 'ID', id: true, width: '56px' },
  { key: 'title', label: 'Título', primary: true },
  { key: 'project', label: 'Proyecto', width: '12%' },
  { key: 'type', label: 'Tipo', width: '112px' },
  { key: 'state', label: 'Estado', width: '136px' },
  { key: 'priority', label: 'Prioridad', width: '92px' },
  { key: 'responsible', label: 'Responsable', width: '13%' },
  { key: 'workedHours', label: 'Hs. Trab.', numeric: true, width: '80px' },
  { key: 'createdAt', label: 'Creación', numeric: true, width: '100px' },
];

const STATE_OPTIONS = REQUIREMENT_STATE_ORDER.map((state) => ({
  value: state,
  label: REQUIREMENT_STATE_LABELS[state],
}));

const GROUPS = [
  { key: 'state', label: 'Estado', options: STATE_OPTIONS },
  { key: 'type', label: 'Tipo', options: REQUIREMENT_TYPE_OPTIONS },
  { key: 'priority', label: 'Prioridad', options: REQUIREMENT_PRIORITY_OPTIONS },
];

function formatDay(value: string): string {
  try {
    return labelFromDate(new Date(value), 'DD/MM/YYYY');
  } catch {
    return '—';
  }
}

function Responsible({ people }: { readonly people: Requirement['responsiblePeople'] }) {
  const summary = responsibleSummary(people);
  if (!summary) return <span className={styles.muted}>Sin asignar</span>;
  return (
    <span className={styles.whoCell}>
      <Who name={summary.name} extra={summary.extra} title={summary.all} />
    </span>
  );
}

/**
 * «Requisitos» (REQ-25, block LIS): the listing bar, the table and its foot. The list, its total,
 * the counts of the panel and of each quick filter are asked in parallel (DEC-46); the page is
 * served by the api (DEC-47).
 */
export function RequirementList() {
  const { state, go, me } = useListing(REQUIREMENT_LISTING);
  const filters = apiFilters(state, REQUIREMENT_LISTING);
  const { data: requirements = [], isLoading } = useRequirements({
    filters: {
      ...filters,
      sort: state.sort,
      page: state.page,
      limit: state.limit,
      // Fixed, not a user filter: «Hs. Trab.» is part of the screen (S-045).
      include: 'totalMinutes',
    },
  });
  const { data: total } = useQuery({
    queryKey: ['requirements', 'total', filters],
    queryFn: () => getRequirementsCount(filters),
  });

  const { data: projects = [] } = useProjects({ filters: { state: 'analisis,activo' } });
  const projectOptions = [...projects]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((project) => ({ label: project.name, value: String(project.id) }));
  const keyId = Number(state.key) || 0;
  const keyKnown = projectOptions.some((option) => option.value === state.key);
  const { data: keyProject } = useProject({ id: keyId, enabled: keyId > 0 && !keyKnown });
  const { data: persons = [] } = usePersons();
  const clientId = Number(state.extras.clientId) || 0;
  const { data: client } = useClient({ id: clientId, enabled: clientId > 0 });

  // A page that no longer exists (an old link) shows the last one (LIS-09).
  const lastPage = total === undefined ? null : Math.max(1, Math.ceil(total / state.limit));
  useEffect(() => {
    if (lastPage !== null && state.page > lastPage) go({ ...state, page: lastPage }, true);
  }, [lastPage, state, go]);

  const filtered = hasFilters(state, REQUIREMENT_LISTING) || Boolean(state.search);

  const rows: TableRow[] = requirements.map((req: Requirement) => ({
    id: req.id,
    title: (
      <Link href={`/requirements/${req.id}`} className={styles.titleLink} title={req.title}>
        {req.title}
      </Link>
    ),
    project: req.project ? (
      <RowFilter
        title={`Filtrar por ${req.project.name}`}
        onClick={() => go((current) => change(current, { key: String(req.project?.id) }))}
      >
        {req.project.name}
      </RowFilter>
    ) : (
      '—'
    ),
    type: <Badge variant="tag" label={getTypeLabel(req.type)} />,
    state: (
      <Badge
        variant="state"
        size="sm"
        family={REQUIREMENT_STATE_FAMILY[req.state] ?? 'neutral'}
        label={REQUIREMENT_STATE_LABELS[req.state]}
      />
    ),
    priority: <Priority level={req.priority} label={REQUIREMENT_PRIORITY_LABELS[req.priority]} />,
    responsible: <Responsible people={req.responsiblePeople} />,
    workedHours: req.totalMinutes ? formatMinutes(req.totalMinutes) : '—',
    createdAt: formatDay(req.createdAt),
  }));

  return (
    <div className={styles.wrapper}>
      <ListingBar
        config={REQUIREMENT_LISTING}
        queryKey="requirements"
        fetchCounts={getRequirementsCounts}
        fetchCount={getRequirementsCount}
        keyFilter={{
          label: 'Proyecto',
          placeholder: 'Proyecto: escribí para buscar',
          options: projectOptions,
          chosenLabel: keyProject?.name,
          icon: 'projects',
        }}
        search={{ label: 'Buscar requisito', placeholder: 'Buscar por nombre o ID' }}
        groups={GROUPS}
        persons={persons.map((person) => ({
          value: String(person.id),
          label: `${person.firstName} ${person.lastName}`.trim(),
        }))}
        sortOptions={REQUIREMENT_SORT_OPTIONS}
        extraTokens={
          clientId > 0
            ? { clientId: { name: 'Actor', value: client?.name ?? String(clientId) } }
            : {}
        }
      />

      <div className={styles.card}>
        <Table
          columns={COLUMNS}
          rows={rows}
          loading={isLoading}
          ariaLabel="Tabla de requisitos"
          emptyState={
            filtered ? (
              <EmptyState
                variant="filtered"
                message="Ningún requisito coincide"
                exit={{
                  label: 'Limpiar filtros y búsqueda',
                  onClick: () => go((current) => clearAll(current, REQUIREMENT_LISTING, me.id)),
                }}
              />
            ) : (
              <EmptyState variant="list" message="Todavía no hay requisitos." />
            )
          }
        />
        <ListFooter
          total={total ?? 0}
          page={state.page}
          limit={state.limit}
          noun="requisitos"
          pageSizeOptions={PAGE_SIZES}
          onPageChange={(page) => go((current) => ({ ...current, page }))}
          onPageSizeChange={(size) => go((current) => change(current, { limit: size }))}
        />
      </div>
    </div>
  );
}
