'use client';

import React, { useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge, EmptyState, Priority, Table } from '@/shared/components/ui';
import { labelFromDate } from '@/shared/utils/dateFormatter';
import { formatMinutes } from '@/shared/utils/format-minutes';
import { useRequirements } from '../../hooks/useRequirements';
import { useRequirementsCount } from '../../hooks/useRequirementsCount';
import {
  REQUIREMENT_PRIORITY_LABELS,
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  responsibleSummary,
} from '../../utils/requirementDisplay';
import { getTypeLabel } from '../../utils/requirementHelpers';
import { RequirementFilters } from '../RequirementFilters';
import { ListFooter, Who } from '../WorkKit';
import styles from './RequirementList.module.scss';
import type { Requirement, RequirementFilters as Filters } from '../../types/requirement.types';
import type { TableColumn, TableRow } from '@/shared/components/ui/Table';

interface RequirementListProps {
  readonly filters: Filters;
}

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

export function RequirementList({ filters }: RequirementListProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: requirements = [], isLoading } = useRequirements({ filters });
  // `count=true` ignores `include` in the api: the count is an integer (S-045).
  const { include: _include, ...countFilters } = filters;
  void _include;
  const { data: count = 0 } = useRequirementsCount(countFilters);

  const limit = Number(filters.limit) || 15;
  const page = Number(filters.page) || 1;
  const isFiltered = Boolean(
    filters.search ||
    filters.projectId ||
    filters.clientId ||
    filters.type ||
    filters.priority ||
    filters.tag ||
    (filters.state && filters.state !== 'all')
  );

  const updateFilter = useCallback(
    (key: keyof Filters, value: string) => {
      const params = new URLSearchParams(searchParams?.toString());
      // `state` is the exception: a URL without `state` means the default of four states, so the
      // sentinel 'all' is written instead of deleted (S-041). The rest delete on empty or 'all'.
      if (key === 'state' ? !value : !value || value === 'all') {
        params.delete(key as string);
      } else {
        params.set(key as string, value);
      }
      params.delete('page');
      router.push(`/requirements?${params.toString()}`);
    },
    [router, searchParams]
  );

  const handleLimitChange = useCallback(
    (newLimit: number) => {
      const params = new URLSearchParams(searchParams?.toString());
      params.set('limit', String(newLimit));
      params.set('page', '1');
      router.push(`/requirements?${params.toString()}`);
    },
    [router, searchParams]
  );

  const rows: TableRow[] = requirements.map((req: Requirement) => ({
    id: req.id,
    title: (
      <Link href={`/requirements/${req.id}`} className={styles.titleLink} title={req.title}>
        {req.title}
      </Link>
    ),
    project: (
      <span className={styles.cellText} title={req.project?.name ?? '—'}>
        {req.project?.name ?? '—'}
      </span>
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
      <RequirementFilters filters={filters} onChange={updateFilter} />

      <div className={styles.card}>
        <Table
          columns={COLUMNS}
          rows={rows}
          loading={isLoading}
          ariaLabel="Tabla de requisitos"
          emptyState={
            <EmptyState
              variant={isFiltered ? 'filtered' : 'list'}
              message="No se encontraron requisitos"
            />
          }
        />
        <ListFooter
          total={count}
          page={page}
          limit={limit}
          noun="requisitos"
          basePath="/requirements"
          pageSizeOptions={[15, 20, 25]}
          onPageSizeChange={handleLimitChange}
        />
      </div>
    </div>
  );
}
