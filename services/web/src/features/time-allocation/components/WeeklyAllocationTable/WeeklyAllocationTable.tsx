'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'react-toastify';
import {
  FilterToken,
  FiltersButton,
  FilteringBy,
  SearchBox,
} from '@/features/requirements/components/WorkKit/ListBar';
import workKitStyles from '@/features/requirements/components/WorkKit/WorkKit.module.scss';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Icon } from '@/shared/components/ui/Icon';
import { Loader } from '@/shared/components/ui/Loader';
import { ViewHeader } from '@/shared/components/ui/ViewHeader';
import { addDays, formatWeekRange } from '@/shared/components/ui/WeekNav/weekFormat';
import { cn } from '@/shared/utils/cn';
import { calendarDayIn, mondayOfWeekIn } from '@/shared/utils/team-time-zone';
import { useHoursPerDay } from '../../hooks/useHoursPerDay';
import { useSaveAllocations } from '../../hooks/useSaveAllocations';
import { useWeekAllocations } from '../../hooks/useWeekAllocations';
import {
  formatHours,
  formatOneDecimal,
  formatPercentage,
  minutesToHours,
  weeklyCapacityHours,
} from '../../utils/allocationHours';
import {
  NO_FILTERS,
  allocationView,
  cellKey,
  personMinutes,
  type AllocationFilters,
  type CellMinutes,
  type GroupKey,
} from '../../utils/allocationView';
import { AllocationCell } from '../AllocationCell';
import { PersonFilter } from '../PersonFilter';
import { WeekSwitcher } from '../WeekSwitcher';
import styles from './WeeklyAllocationTable.module.scss';
import type {
  PersonBasic,
  WeekAllocation,
  WeekAllocationSaveItem,
} from '../../types/time-allocation.types';

export { formatOneDecimal };

// weekStart es un string 'YYYY-MM-DD' en todo el feature (API, hooks). WeekNav trabaja con
// Date; estas dos funciones son la conversión en el borde, sin tocar weekFormat.ts.
const weekStartStrToDate = (weekStart: string): Date => {
  const [y, m, d] = weekStart.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const dateToWeekStartStr = (date: Date): string => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// The current week is the one of the team time zone, the same core uses to accept a week
// (ASG-07, ASG-08, DEC-31): never the browser's zone nor UTC.
const getCurrentWeekStart = (timeZone: string): string => mondayOfWeekIn(new Date(), timeZone);

const getPreviousWeekStart = (weekStart: string): string =>
  dateToWeekStartStr(addDays(weekStartStrToDate(weekStart), -7));

/** A project's total: «–» when it has none, as the design's matrix shows it. */
const formatTotal = (hours: number): string => (hours === 0 ? '–' : formatHours(hours));

const formatPersonName = (person: PersonBasic): string =>
  `${person.firstName} ${person.lastName.charAt(0)}.`;

/** The project types of the panel «Filtros» (ASG-12, DEC-33): the product's types. */
const PROJECT_TYPE_OPTIONS: readonly { label: string; value: string }[] = [
  { label: 'Comercial', value: 'comercial' },
  { label: 'Interno', value: 'interno' },
  { label: 'Investigación', value: 'investigacion' },
  { label: 'Propuesta', value: 'propuesta' },
];

/** The minutes of each cell of a week, as the api keeps them (790-AC-02). */
const minutesOf = (allocations: readonly WeekAllocation[]): Record<string, number> => {
  const cells: Record<string, number> = {};
  allocations.forEach((alloc) => {
    cells[cellKey(alloc.personId, alloc.projectId)] = alloc.minutes;
  });
  return cells;
};

/** Minutes by cell, without the cells at 0: a cell at 0 is no allocation. */
const withoutZeros = (state: CellMinutes): Record<string, number> =>
  Object.fromEntries(Object.entries(state).filter(([, minutes]) => minutes !== 0));

const sameAllocations = (a: CellMinutes, b: CellMinutes): boolean => {
  const left = withoutZeros(a);
  const right = withoutZeros(b);
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
};

/** Typing in a field is never the `/` shortcut. */
const isTyping = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return (
    element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName ?? '')
  );
};

export interface WeeklyAllocationTableProps {
  /** «zona horaria del equipo» (JIKU_TIME_ZONE), given by the server. */
  readonly timeZone: string;
}

export function WeeklyAllocationTable({ timeZone }: WeeklyAllocationTableProps) {
  const [weekStart, setWeekStart] = useState(() => getCurrentWeekStart(timeZone));
  // The minutes of each cell as the grid shows them, saved or not (ASG-05, 790-AC-02).
  const [cells, setCells] = useState<Record<string, number>>({});
  const [isPreloaded, setIsPreloaded] = useState(false);
  // Set when the week shown was just saved (requirement 704): a week saved with every cell at 0 has no
  // allocations, but it was not opened, so it is not preloaded until it is opened again (ASG-10).
  const [savedHere, setSavedHere] = useState(false);
  const [openCell, setOpenCell] = useState<string | null>(null);
  // ASG-12, ASG-04: the search, the filters and what is folded stay when the week changes, until
  // the screen is left.
  const [filters, setFilters] = useState<AllocationFilters>(NO_FILTERS);
  const [collapsed, setCollapsed] = useState<ReadonlySet<GroupKey>>(() => new Set(['analysis']));
  const barRef = useRef<HTMLDivElement>(null);

  const { data: session } = useSession();
  const isAdmin = session?.user?.roles?.includes('admin') ?? false;

  const {
    data: weekData,
    isLoading: isLoadingAllocations,
    isError: isErrorAllocations,
  } = useWeekAllocations(weekStart);

  const {
    data: hoursPerDayData,
    isLoading: isLoadingHours,
    isError: isErrorHours,
  } = useHoursPerDay();

  const saveMutation = useSaveAllocations();

  // Stable handlers that take the cell (requirement 704): the memoized cells that did not change
  // are not rendered again when one value changes or a menu opens.
  const handleOpenCell = useCallback((cellId: string) => setOpenCell(cellId), []);
  const handleCloseCell = useCallback(() => setOpenCell(null), []);
  const handlePick = useCallback((cellId: string, minutes: number) => {
    setCells((prev) => ({ ...prev, [cellId]: minutes }));
  }, []);

  const handleWeekChange = useCallback((newWeekStart: string) => {
    setWeekStart(newWeekStart);
    // What was shown belongs to the week left behind: the new week starts from its own data
    // or from its preload, never from the values of the week viewed before.
    setCells({});
    setIsPreloaded(false);
    setSavedHere(false);
    setOpenCell(null);
  }, []);

  const hoursPerDay = hoursPerDayData?.hoursPerDay ?? 6;
  const capacityHours = weeklyCapacityHours(hoursPerDay);

  const allocations = useMemo(() => weekData?.allocations ?? [], [weekData?.allocations]);
  const persons = useMemo(() => weekData?.persons ?? [], [weekData?.persons]);
  const projects = useMemo(() => weekData?.projects ?? [], [weekData?.projects]);

  const isLoading = isLoadingAllocations || isLoadingHours;
  const isError = isErrorAllocations || isErrorHours;

  // ASG-08: the current week, and whether today is Sunday, in the team time zone (DEC-31).
  const isWeekEditable = useCallback(
    (week: string): boolean => {
      const today = new Date();
      const currentMonday = mondayOfWeekIn(today, timeZone);
      const isSunday = calendarDayIn(today, timeZone).weekday === 0;

      if (isSunday) {
        return week > currentMonday;
      }

      return week >= currentMonday;
    },
    [timeZone]
  );

  const isEditable = useMemo(() => {
    return isAdmin && isWeekEditable(weekStart);
  }, [isAdmin, weekStart, isWeekEditable]);

  const currentWeekStart = useMemo(() => getCurrentWeekStart(timeZone), [timeZone]);
  const isCurrentWeek = weekStart === currentWeekStart;

  const previousWeekStart = useMemo(() => getPreviousWeekStart(weekStart), [weekStart]);

  // Only a week KNOWN to have no allocations is preloaded (ASG-10): while it is loading its
  // allocations are not known, and preloading then would show, under the preload notice, a week
  // that may have its own.
  const isOpenedWeekEmpty = weekData !== undefined && weekData.allocations.length === 0;

  const shouldFetchPrevious = useMemo(() => {
    return isOpenedWeekEmpty && isAdmin && isEditable && !savedHere;
  }, [isOpenedWeekEmpty, isAdmin, isEditable, savedHere]);

  const { data: previousWeekData } = useWeekAllocations(previousWeekStart, {
    enabled: shouldFetchPrevious,
  });

  useEffect(() => {
    if (isError) {
      toast.error('Error al cargar las asignaciones de tiempo');
    }
  }, [isError]);

  useEffect(() => {
    if (allocations.length > 0) {
      setCells(minutesOf(allocations));
      setIsPreloaded(false);
    }
  }, [allocations]);

  useEffect(() => {
    if (
      shouldFetchPrevious &&
      previousWeekData?.allocations &&
      previousWeekData.allocations.length > 0
    ) {
      setCells(minutesOf(previousWeekData.allocations));
      setIsPreloaded(true);
    }
  }, [shouldFetchPrevious, previousWeekData]);

  // ASG-12: `/` takes the cursor to «Buscar proyecto», unless something is being typed.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const input = barRef.current?.querySelector<HTMLInputElement>(
        'input[aria-label="Buscar proyecto"]'
      );
      if (!input) return;
      event.preventDefault();
      input.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const view = useMemo(
    () => allocationView(persons, projects, cells, filters),
    [persons, projects, cells, filters]
  );

  const hasChanges = useMemo(
    // A cell at 0 is no allocation: emptying a cell the week did not have is no change, and a week
    // whose cells were all set to 0 and saved has nothing left to save (ASG-05, ASG-06).
    () => !sameAllocations(cells, minutesOf(allocations)),
    [cells, allocations]
  );

  const handleSave = useCallback(() => {
    const allocationItems: WeekAllocationSaveItem[] = [];

    Object.entries(cells).forEach(([key, minutes]) => {
      if (minutes > 0) {
        const [personIdStr, projectIdStr] = key.split('-');
        allocationItems.push({
          personId: parseInt(personIdStr, 10),
          projectId: parseInt(projectIdStr, 10),
          minutes,
        });
      }
    });

    saveMutation.mutate(
      { weekStart, allocations: allocationItems },
      {
        onSuccess: () => {
          toast.success('Cambios guardados correctamente');
          setIsPreloaded(false);
          setSavedHere(true);
        },
        onError: (error: unknown) => {
          const message =
            (error as { message?: string })?.message || 'Error al guardar los cambios';
          toast.error(message);
        },
      }
    );
  }, [cells, weekStart, saveMutation]);

  const setFilter = useCallback(
    <K extends keyof AllocationFilters>(key: K, value: AllocationFilters[K]) =>
      setFilters((current) => ({ ...current, [key]: value })),
    []
  );

  const toggleGroup = (key: GroupKey) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // ASG-12: each type's chip counts the projects of the week with that type.
  const typeOptions = useMemo(
    () =>
      PROJECT_TYPE_OPTIONS.map((option) => ({
        ...option,
        count: projects.filter((project) => project.type === option.value).length,
      })),
    [projects]
  );

  const personOptions = useMemo(
    () =>
      persons.map((person) => ({ id: person.id, name: `${person.firstName} ${person.lastName}` })),
    [persons]
  );

  // ASG-12, DEC-62: the groups of the panel in use, not the options chosen in them.
  const groupsInUse = [filters.types, filters.personIds].filter((group) => group.length > 0).length;
  const typeLabel = (type: string) =>
    PROJECT_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;

  const shownCapacity = capacityHours * view.persons.length;
  const shownHours = minutesToHours(view.minutes);
  const gridColumns = `232px repeat(${view.persons.length}, minmax(72px, 1fr)) 80px`;
  const rangeLabel = formatWeekRange(weekStartStrToDate(weekStart));
  const hasProjects = !isLoading && !isError && projects.length > 0;
  const hasGrid = hasProjects && view.groups.length > 0;

  return (
    <div className={styles.container}>
      <ViewHeader
        variant="list"
        title="Asignación de tiempo"
        subtitle={
          <>
            <span>{rangeLabel}</span>
            {hasProjects && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <b className={styles.subFigure}>{formatHours(shownHours)}</b> asignadas de{' '}
                  {formatHours(shownCapacity)}
                </span>
              </>
            )}
          </>
        }
        actions={
          <div className={styles.actions}>
            {isEditable && hasProjects && (
              // DEC-45: the week is saved whole, and only when something changed (ASG-05).
              <Button
                size="sm"
                onClick={handleSave}
                loading={saveMutation.isPending}
                disabled={!hasChanges}
              >
                Guardar
              </Button>
            )}
            <WeekSwitcher
              rangeLabel={rangeLabel}
              isCurrentWeek={isCurrentWeek}
              onPrevious={() => handleWeekChange(getPreviousWeekStart(weekStart))}
              onCurrent={() => handleWeekChange(currentWeekStart)}
              onNext={() =>
                handleWeekChange(dateToWeekStartStr(addDays(weekStartStrToDate(weekStart), 7)))
              }
            />
          </div>
        }
      />

      <div className={styles.bars} ref={barRef}>
        <div className={styles.bar} role="toolbar" aria-label="Opciones de la asignación">
          <SearchBox
            label="Buscar proyecto"
            placeholder="Buscar proyecto"
            value={filters.search}
            onSearch={(search) => setFilter('search', search)}
          />
          <FiltersButton
            activeCount={groupsInUse}
            groups={[
              {
                key: 'type',
                label: 'Tipo de proyecto',
                options: typeOptions,
                selected: filters.types,
                multiple: true,
                onChange: (selected) => setFilter('types', selected),
              },
            ]}
          >
            <PersonFilter
              persons={personOptions}
              selected={filters.personIds}
              onChange={(selected) => setFilter('personIds', selected)}
            />
          </FiltersButton>
          <button
            type="button"
            className={cn(workKitStyles.ibtn, { [workKitStyles.ibtnOn]: filters.onlyAssigned })}
            aria-pressed={filters.onlyAssigned}
            onClick={() => setFilter('onlyAssigned', !filters.onlyAssigned)}
          >
            <span
              className={cn(styles.cbx, { [styles.cbxOn]: filters.onlyAssigned })}
              aria-hidden="true"
            >
              <Icon name="check" size={12} />
            </span>
            Solo con asignación
          </button>
          <span className={styles.spacer} />
          <span className={styles.caption}>
            {isEditable ? 'Hacé clic en una celda para asignar horas · ' : ''}% de la semana de la
            persona
          </span>
        </div>
        {groupsInUse > 0 && (
          <FilteringBy
            onClear={() => setFilters((current) => ({ ...current, types: [], personIds: [] }))}
          >
            {filters.types.map((type) => (
              <FilterToken
                key={`type-${type}`}
                name="Tipo"
                value={typeLabel(type)}
                onRemove={() =>
                  setFilter(
                    'types',
                    filters.types.filter((current) => current !== type)
                  )
                }
              />
            ))}
            {filters.personIds.map((id) => (
              <FilterToken
                key={`person-${id}`}
                name="Persona"
                value={personOptions.find((person) => person.id === id)?.name ?? String(id)}
                onRemove={() =>
                  setFilter(
                    'personIds',
                    filters.personIds.filter((current) => current !== id)
                  )
                }
              />
            ))}
          </FilteringBy>
        )}
      </div>

      {isPreloaded && (
        <div className={styles.preloadBanner} role="status">
          <span>Valores precargados de la semana anterior</span>
        </div>
      )}

      {isLoading && (
        <div className={styles.loaderContainer}>
          <Loader label="Cargando asignaciones..." />
        </div>
      )}

      {!isLoading && isError && (
        <div className={styles.errorState} role="alert">
          <p>No se pudieron cargar las asignaciones. Intentá de nuevo más tarde.</p>
        </div>
      )}

      {!isLoading && !isError && projects.length === 0 && (
        <EmptyState variant="list" message="No hay proyectos con asignaciones para esta semana." />
      )}

      {hasProjects && !hasGrid && (
        <EmptyState
          variant="filtered"
          message="Ningún proyecto coincide con la búsqueda o los filtros"
          exit={{ label: 'Limpiar filtros y búsqueda', onClick: () => setFilters(NO_FILTERS) }}
        />
      )}

      {hasGrid && (
        <div className={styles.matrixCard}>
          <div
            role="table"
            aria-label="Asignación semanal de proyecto por persona"
            className={styles.matrix}
            style={{ ['--matrix-columns' as string]: gridColumns }}
          >
            <div role="row" className={cn(styles.row, styles.headRow)}>
              <div role="columnheader" className={styles.headLabel}>
                Proyecto
              </div>
              {view.persons.map((person) => {
                // ASG-13: a person's head counts all their hours of the week, whatever is shown.
                const hours = minutesToHours(personMinutes(cells, person.id, projects));
                const over = hours > capacityHours + 1e-9;
                return (
                  <div
                    key={person.id}
                    role="columnheader"
                    aria-label={formatPersonName(person)}
                    className={cn(styles.colh, { [styles.colhOver]: over })}
                    title={`${person.firstName} ${person.lastName}`}
                  >
                    <span className={styles.colhName}>{formatPersonName(person)}</span>
                    <span className={styles.colhHours} data-testid="person-hours">
                      {formatOneDecimal(hours)} / {formatHours(capacityHours)}
                    </span>
                    <span className={styles.meter} aria-hidden="true">
                      <i
                        style={{
                          width: `${capacityHours > 0 ? Math.min(100, (hours / capacityHours) * 100) : 0}%`,
                        }}
                      />
                    </span>
                  </div>
                );
              })}
              <div role="columnheader" className={cn(styles.headLabel, styles.headTotal)}>
                Total
              </div>
            </div>

            {view.groups.map((group) => {
              const expanded = !collapsed.has(group.key);
              return (
                <React.Fragment key={group.key}>
                  <div role="row" className={styles.groupRow}>
                    <div role="cell" className={styles.groupCell}>
                      <button
                        type="button"
                        className={styles.group}
                        aria-expanded={expanded}
                        onClick={() => toggleGroup(group.key)}
                      >
                        <span className={cn(styles.chevron, { [styles.chevronOpen]: expanded })}>
                          <Icon name="chevronRight" size={16} />
                        </span>
                        <span>{group.label}</span>
                        <span className={styles.count}>{group.projects.length}</span>
                        <span className={styles.groupHours}>
                          {formatHours(minutesToHours(group.minutes))}
                        </span>
                      </button>
                    </div>
                  </div>
                  {expanded &&
                    group.projects.map((project) => {
                      const totalHours = minutesToHours(
                        view.persons.reduce(
                          (sum, person) => sum + (cells[cellKey(person.id, project.id)] ?? 0),
                          0
                        )
                      );
                      return (
                        <div key={project.id} role="row" className={cn(styles.row, styles.bodyRow)}>
                          <div role="rowheader" className={styles.projectName} title={project.name}>
                            {project.name}
                          </div>
                          {view.persons.map((person) => {
                            const key = cellKey(person.id, project.id);
                            return (
                              <div key={person.id} role="cell" className={styles.cellWrap}>
                                <AllocationCell
                                  cellId={key}
                                  personName={`${person.firstName} ${person.lastName}`}
                                  projectName={project.name}
                                  minutes={cells[key] ?? 0}
                                  hoursPerDay={hoursPerDay}
                                  editable={isEditable}
                                  open={openCell === key}
                                  onOpen={handleOpenCell}
                                  onClose={handleCloseCell}
                                  onPick={handlePick}
                                />
                              </div>
                            );
                          })}
                          <div role="cell" className={styles.totalCell}>
                            {formatTotal(totalHours)}
                          </div>
                        </div>
                      );
                    })}
                </React.Fragment>
              );
            })}

            <div className={styles.tblFoot} role="row">
              <span role="rowheader">Total de la semana</span>
              <span role="cell" className={styles.footFigure}>
                {formatHours(shownHours)} de {formatHours(shownCapacity)} de capacidad ·{' '}
                {formatPercentage(shownCapacity > 0 ? (shownHours / shownCapacity) * 100 : 0)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
