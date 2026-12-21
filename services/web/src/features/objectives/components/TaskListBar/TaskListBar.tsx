'use client';
import React, { useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePersons } from '@/features/auth';
import { useProjects } from '@/features/projects';
import {
  BarSpacer,
  FiltersButton,
  FilterToken,
  ListBar,
  ListFooter,
  SearchBox,
  SearchCombo,
  SortButton,
  type FilterGroup,
} from '@/features/requirements/components/WorkKit';
import {
  personName,
  TASK_AREA_OPTIONS,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
} from '../../utils/taskDisplay';

const BASE_PATH = '/objectives';

/** The orders the listing offered before requirement 134 (TAR-21). */
const SORT_OPTIONS = [
  { value: '-createdAt', label: 'Más recientes' },
  { value: 'createdAt', label: 'Más antiguas' },
];

const STATE_OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));

/** Applies one URL filter and goes back to the first page, as the listing always did. */
function useChangeFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  return useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams?.toString());
      Object.entries(changes).forEach(([name, value]) => {
        if (value === null || value === '') params.delete(name);
        else params.set(name, value);
      });
      params.set('page', '1');
      router.push(`${BASE_PATH}?${params.toString()}`);
    },
    [router, searchParams]
  );
}

/**
 * The bar of «Tareas» (requirement 134, TAR-21): project combo, search, «Filtros» with Estado
 * (default «Activa»), Área and Responsable, and the order. Same URL parameters and defaults as
 * before: `state=activo`, `sort=-createdAt`.
 */
export function TaskListBar() {
  const searchParams = useSearchParams();
  const changeFilter = useChangeFilter();
  const { data: projects = [] } = useProjects({
    filters: { sort: 'name', state: 'activo,analisis' },
  });
  const { data: persons = [] } = usePersons();

  const stateParam = searchParams?.get('state');
  const selectedStates =
    stateParam === 'all' ? [] : (stateParam?.split(',').filter(Boolean) ?? ['activo']);
  const area = searchParams?.get('area');
  const selectedArea = area && area !== 'all' ? area : null;
  const personId = searchParams?.get('personId');
  const selectedPerson = personId && personId !== 'all' ? personId : null;
  const projectId = searchParams?.get('projectId');
  const sort = searchParams?.get('sort') || '-createdAt';

  const projectOptions = projects.map((project) => ({
    value: String(project.id ?? ''),
    label: project.name,
  }));
  const personOptions = persons.map((person) => ({
    value: String(person.id ?? ''),
    label: personName(person),
  }));

  const groups: FilterGroup[] = [
    {
      key: 'state',
      label: 'Estado',
      multiple: true,
      options: STATE_OPTIONS,
      selected: selectedStates,
      onChange: (selected) =>
        changeFilter({ state: selected.length === 0 ? 'all' : selected.join(',') }),
    },
    {
      key: 'area',
      label: 'Área',
      options: TASK_AREA_OPTIONS,
      selected: selectedArea ? [selectedArea] : [],
      onChange: (selected) => changeFilter({ area: selected[0] ?? null }),
    },
    {
      key: 'personId',
      label: 'Responsable',
      options: personOptions,
      selected: selectedPerson ? [selectedPerson] : [],
      onChange: (selected) => changeFilter({ personId: selected[0] ?? null }),
    },
  ];
  const activeCount = groups.filter((group) => group.selected.length > 0).length;

  const stateText = selectedStates.map((state) => TASK_STATE_LABELS[state] ?? state).join(', ');
  const areaText =
    TASK_AREA_OPTIONS.find((option) => option.value === selectedArea)?.label ?? selectedArea;
  const personText =
    personOptions.find((option) => option.value === selectedPerson)?.label ?? selectedPerson;

  return (
    <>
      <ListBar>
        <SearchCombo
          label="Proyecto"
          placeholder="Proyecto: escribí para buscar"
          options={projectOptions}
          value={projectId && projectId !== 'all' ? projectId : ''}
          onChange={(value) => changeFilter({ projectId: value || null })}
        />
        <SearchBox
          label="Buscar tarea"
          placeholder="Buscar por nombre"
          value={searchParams?.get('search') ?? ''}
          onSearch={(value) => changeFilter({ search: value || null })}
        />
        <FiltersButton groups={groups} activeCount={activeCount} />
        <BarSpacer />
        <SortButton
          options={SORT_OPTIONS}
          value={sort}
          onChange={(value) => changeFilter({ sort: value })}
        />
      </ListBar>
      {activeCount > 0 && (
        <ListBar>
          {selectedStates.length > 0 && (
            <FilterToken
              name="Estado"
              value={stateText}
              onRemove={() => changeFilter({ state: 'all' })}
            />
          )}
          {selectedArea && (
            <FilterToken
              name="Área"
              value={areaText ?? ''}
              onRemove={() => changeFilter({ area: null })}
            />
          )}
          {selectedPerson && (
            <FilterToken
              name="Responsable"
              value={personText ?? ''}
              onRemove={() => changeFilter({ personId: null })}
            />
          )}
        </ListBar>
      )}
    </>
  );
}

/** «1–20 de 49 tareas», the pager and the rows per page (TAR-17: up to 30 per page). */
export function TaskListFooter({
  total,
  page,
  limit,
}: {
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}) {
  const changeFilter = useChangeFilter();
  return (
    <ListFooter
      total={total}
      page={page}
      limit={limit}
      noun="tareas"
      basePath={BASE_PATH}
      pageSizeOptions={[10, 20, 30]}
      onPageSizeChange={(size) => changeFilter({ limit: String(size) })}
    />
  );
}
