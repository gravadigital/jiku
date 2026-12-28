'use client';

import React, { useCallback, useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { usePersons } from '@/features/auth';
import { usePendingAddress } from '@/shared/hooks/usePendingAddress';
import {
  activeQuick,
  apiFilters,
  applyQuick,
  change,
  clearAll,
  clearFilters,
  groupsInUse,
  offeredQuickFilters,
  parseListing,
  quickApiFilters,
  serializeListing,
  withGroup,
  withoutExtra,
  type ListingConfig,
  type ListingState,
} from '@/shared/utils/listingState';
import {
  BarSpacer,
  FiltersButton,
  FilteringBy,
  FilterToken,
  ListBar,
  QuickFilterButton,
  SearchBox,
  SearchCombo,
  SortButton,
  useSlashShortcut,
  type ComboOption,
  type FilterGroup,
} from './ListBar';
import styles from './WorkKit.module.scss';
import type { IconName } from '@/shared/components/ui/Icon';

type Counts = Record<string, Record<string, number>>;

/** The person of whoever signed in (PER-02): the one linked to the token's `sub`, or null. */
export function useMyPerson(): { id: string | null; name: string | null } {
  const { data: session } = useSession();
  const { data: persons = [] } = usePersons();
  const sub = session?.user?.zitadelId;
  return useMemo(() => {
    const person = sub ? persons.find((candidate) => candidate.userId === sub) : undefined;
    if (!person?.id) return { id: null, name: null };
    return { id: String(person.id), name: `${person.firstName} ${person.lastName}`.trim() };
  }, [persons, sub]);
}

/** The listing of the address, and how to go to another state of it (LIS-04). */
/** The next state of a listing, or how to make it from the latest one (LIS-04). */
export type ListingUpdate = ListingState | ((current: ListingState) => ListingState);

export function useListing(config: ListingConfig) {
  const { params, latest, navigate } = usePendingAddress();
  const me = useMyPerson();
  const state = useMemo(() => parseListing(params, config, me.id), [params, config, me.id]);
  // A function builds on what was asked last, even if the address has not moved yet (LIS-04).
  const go = useCallback(
    (update: ListingUpdate, replace = false) => {
      const next =
        typeof update === 'function' ? update(parseListing(latest(), config, me.id)) : update;
      navigate(serializeListing(next, config), { replace });
    },
    [config, latest, me.id, navigate]
  );
  return { state, go, me };
}

export interface ListingGroup {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export interface ListingBarProps {
  readonly config: ListingConfig;
  /** Prefix of the query keys of the counts (`projects`, `requirements`, `objectives`). */
  readonly queryKey: string;
  readonly fetchCounts: (filters: Record<string, string>) => Promise<Counts>;
  readonly fetchCount: (filters: Record<string, string>) => Promise<number>;
  readonly keyFilter: {
    readonly label: string;
    readonly placeholder: string;
    readonly options: readonly ComboOption[];
    /** The name of the chosen value when it is not among the options (a finished project). */
    readonly chosenLabel?: string;
    readonly icon: IconName;
  };
  readonly search: { readonly label: string; readonly placeholder: string };
  readonly groups: readonly ListingGroup[];
  /** The Responsable of the panel, when the screen has it. */
  readonly persons?: readonly { readonly value: string; readonly label: string }[];
  readonly sortOptions: readonly ComboOption[];
  /** Tokens of the extra filters (the actor of REQ-25): name and value shown. */
  readonly extraTokens?: Readonly<
    Record<string, { readonly name: string; readonly value: string }>
  >;
}

/**
 * The bar of a manager listing (LIS-01): quick filter, key filter, search, «Filtros» with the
 * number of groups in use, the order; under it «Filtrando por» (LIS-07). It asks the counts of the
 * panel and of each quick filter in parallel with the list; without them, it shows no numbers (LIS-E1).
 */
export function ListingBar({
  config,
  queryKey,
  fetchCounts,
  fetchCount,
  keyFilter,
  search,
  groups,
  persons,
  sortOptions,
  extraTokens = {},
}: ListingBarProps) {
  useSlashShortcut();
  const { state, go, me } = useListing(config);
  const filters = apiFilters(state, config);

  const counts = useQuery({
    queryKey: [queryKey, 'counts', filters],
    queryFn: () => fetchCounts(filters),
    retry: false,
  });
  const offered = offeredQuickFilters(config, me.id);
  const quickCounts = useQueries({
    queries: offered.map((quick) => {
      const quickFilters = quickApiFilters(state, config, quick, me.id);
      return {
        queryKey: [queryKey, 'count', quickFilters],
        queryFn: () => fetchCount(quickFilters),
        retry: false,
      };
    }),
  });
  const active = activeQuick(state, config, me.id);
  const countsOk = counts.isSuccess ? counts.data : undefined;

  const chipGroups: FilterGroup[] = groups.map((group) => ({
    key: group.key,
    label: group.label,
    multiple: true,
    options: group.options.map((option) => ({
      ...option,
      count: countsOk?.[group.key]?.[option.value],
    })),
    selected: state.groups[group.key] ?? [],
    onChange: (selected) => go((current) => withGroup(current, group.key, selected)),
  }));

  const personOptions: ComboOption[] = useMemo(() => {
    if (!persons) return [];
    const mine = persons.find((person) => person.value === me.id);
    const rest = persons.filter((person) => person.value !== me.id);
    return mine ? [{ value: mine.value, label: `${mine.label} (yo)` }, ...rest] : [...rest];
  }, [persons, me.id]);

  const tokens: React.ReactNode[] = [];
  groups.forEach((group) => {
    const values = state.groups[group.key] ?? [];
    if (values.length === 0) return;
    const text = values
      .map((value) => group.options.find((option) => option.value === value)?.label ?? value)
      .join(', ');
    tokens.push(
      <FilterToken
        key={group.key}
        name={group.label}
        value={text}
        onRemove={() => go((current) => withGroup(current, group.key, []))}
      />
    );
  });
  if (state.person) {
    const label =
      state.person === me.id
        ? 'Yo'
        : (persons?.find((person) => person.value === state.person)?.label ?? state.person);
    tokens.push(
      <FilterToken
        key="person"
        name="Responsable"
        value={label}
        onRemove={() => go((current) => change(current, { person: null }))}
      />
    );
  }
  Object.keys(state.extras).forEach((name) => {
    const token = extraTokens[name];
    if (!token) return;
    tokens.push(
      <FilterToken
        key={name}
        name={token.name}
        value={token.value}
        onRemove={() => go((current) => withoutExtra(current, name))}
      />
    );
  });

  return (
    <div className={styles.listingBars}>
      <ListBar>
        <QuickFilterButton
          activeId={active?.id ?? null}
          options={offered.map((quick, index) => ({
            id: quick.id,
            label: quick.label,
            count: quickCounts[index]?.isSuccess ? quickCounts[index].data : undefined,
          }))}
          onSelect={(id) => {
            const quick = offered.find((candidate) => candidate.id === id);
            if (quick) go((current) => applyQuick(current, config, quick, me.id));
          }}
        />
        <SearchCombo
          label={keyFilter.label}
          placeholder={keyFilter.placeholder}
          icon={keyFilter.icon}
          options={
            state.key &&
            keyFilter.chosenLabel &&
            !keyFilter.options.some((option) => option.value === state.key)
              ? [...keyFilter.options, { value: state.key, label: keyFilter.chosenLabel }]
              : keyFilter.options
          }
          value={state.key ?? ''}
          onChange={(value) => go((current) => change(current, { key: value || null }))}
        />
        <SearchBox
          label={search.label}
          placeholder={search.placeholder}
          value={state.search}
          onSearch={(value) => go((current) => change(current, { search: value }))}
        />
        <FiltersButton groups={chipGroups} activeCount={groupsInUse(state, config)}>
          {persons && (
            <div className={styles.filterGroup} role="group" aria-label="Responsable">
              <span className={styles.filterGroupLabel}>Responsable</span>
              <SearchCombo
                label="Responsable"
                placeholder="Responsable: escribí para buscar"
                icon="person"
                chosenIcon="person"
                wide={false}
                options={personOptions}
                value={state.person ?? ''}
                onChange={(value) => go((current) => change(current, { person: value || null }))}
              />
            </div>
          )}
        </FiltersButton>
        <BarSpacer />
        <SortButton
          options={sortOptions}
          value={state.sort}
          onChange={(value) => go((current) => change(current, { sort: value }))}
        />
      </ListBar>
      {tokens.length > 0 && (
        <FilteringBy onClear={() => go((current) => clearFilters(current, config))}>
          {tokens}
        </FilteringBy>
      )}
    </div>
  );
}

/** «Limpiar filtros y búsqueda» of an empty listing (LIS-08). */
export function useClearAll(config: ListingConfig) {
  const { go, me } = useListing(config);
  return () => go((current) => clearAll(current, config, me.id));
}
