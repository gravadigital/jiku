'use client';

import React from 'react';
import { useClient } from '@/features/clients/hooks/useClient';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { REQUIREMENT_STATE_LABELS, REQUIREMENT_STATE_ORDER } from '../../utils/requirementDisplay';
import {
  BarSpacer,
  FiltersButton,
  FilterToken,
  ListBar,
  SearchBox,
  SearchCombo,
  SortButton,
  type FilterGroup,
} from '../WorkKit';
import type { RequirementFilters as Filters } from '../../types/requirement.types';

const STATE_OPTIONS = REQUIREMENT_STATE_ORDER.map((state) => ({
  value: state,
  label: REQUIREMENT_STATE_LABELS[state],
}));

const SORT_OPTIONS = [
  { label: 'Más recientes', value: 'recent' },
  { label: 'Más antiguos', value: 'oldest' },
  { label: 'Prioridad', value: 'priority' },
];

interface RequirementFiltersProps {
  readonly filters: Filters;
  readonly onChange: (key: keyof Filters, value: string) => void;
}

function selectedStates(state: Filters['state']): string[] {
  if (!state || state === 'all') return [];
  return String(state).split(',').filter(Boolean);
}

/**
 * The bar of «Requisitos» (requirement 134): project combo, search, «Filtros» with the states
 * and the order — the filters of before (requirement 786 changes them later) with the design's controls.
 * A client filter that came in the URL (REQ-25) shows as a removable token.
 */
export function RequirementFilters({ filters, onChange }: RequirementFiltersProps) {
  const { data: projects = [] } = useProjects({ filters: { state: 'analisis,activo' } });
  const clientId = Number(filters.clientId) || 0;
  const { data: client } = useClient({ id: clientId, enabled: clientId > 0 });

  const projectOptions = [...projects]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ label: p.name, value: String(p.id) }));

  const states = selectedStates(filters.state);
  const groups: FilterGroup[] = [
    {
      key: 'state',
      label: 'Estado',
      multiple: true,
      options: STATE_OPTIONS,
      selected: states,
      // Without any state the sentinel «all» is written: a URL without `state` means the default
      // of four states (S-041).
      onChange: (selected) => onChange('state', selected.length === 0 ? 'all' : selected.join(',')),
    },
  ];

  return (
    <>
      <ListBar>
        <SearchCombo
          label="Proyecto"
          placeholder="Proyecto: escribí para buscar"
          options={projectOptions}
          value={String(filters.projectId ?? '')}
          onChange={(value) => onChange('projectId', value)}
        />
        <SearchBox
          label="Buscar requisito"
          placeholder="Buscar por nombre o ID"
          value={String(filters.search ?? '')}
          onSearch={(value) => onChange('search', value)}
        />
        <FiltersButton groups={groups} activeCount={states.length > 0 ? 1 : 0} />
        <BarSpacer />
        <SortButton
          options={SORT_OPTIONS}
          value={filters.sort ?? 'recent'}
          onChange={(value) => onChange('sort', value)}
        />
      </ListBar>
      {clientId > 0 && (
        <ListBar>
          <FilterToken
            name="Cliente"
            value={client?.name ?? String(clientId)}
            onRemove={() => onChange('clientId', '')}
          />
        </ListBar>
      )}
    </>
  );
}
