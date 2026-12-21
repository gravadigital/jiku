'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'react-toastify';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Loader } from '@/shared/components/ui/Loader';
import { ViewHeader } from '@/shared/components/ui/ViewHeader';
import { addDays, formatWeekRange } from '@/shared/components/ui/WeekNav/weekFormat';
import { cn } from '@/shared/utils/cn';
import { calendarDayIn, mondayOfWeekIn } from '@/shared/utils/team-time-zone';
import { useHoursPerDay } from '../../hooks/useHoursPerDay';
import { useSaveAllocations } from '../../hooks/useSaveAllocations';
import { useWeekAllocations } from '../../hooks/useWeekAllocations';
import { cellTint } from '../../utils/cellTint';
import { EditableCell } from '../EditableCell';
import { WeekSwitcher } from '../WeekSwitcher';
import styles from './WeeklyAllocationTable.module.scss';
import type {
  PersonBasic,
  ProjectBasic,
  WeekAllocationSaveItem,
} from '../../types/time-allocation.types';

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

/**
 * One decimal at most, without the floating-point error of the arithmetic (80% of 30h is
 * 24.000000000000004): rounded first, so a whole value never shows «.0».
 */
export const formatOneDecimal = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return rounded % 1 === 0 ? `${rounded}` : rounded.toFixed(1);
};

const formatPercentage = (value: number): string => `${formatOneDecimal(value)}%`;

const formatHours = (value: number): string => `${formatOneDecimal(value)}h`;

/** «28»: the hours a person has assigned, beside «/ 40h» in the column head (design `.colh`). */
const formatNumber = formatOneDecimal;

/** A project's total: «–» when it has none, as the design's matrix shows it. */
const formatTotal = (value: number): string => (value === 0 ? '–' : formatHours(value));

const formatPersonName = (person: PersonBasic): string => {
  return `${person.firstName} ${person.lastName.charAt(0)}.`;
};

const minutesToPercentage = (minutes: number, hoursPerDay: number): number => {
  const weekTotalMinutes = hoursPerDay * 5 * 60;
  return (minutes / weekTotalMinutes) * 100;
};

const percentageToMinutes = (percentage: number, hoursPerDay: number): number => {
  const weekTotalMinutes = hoursPerDay * 5 * 60;
  return Math.round((percentage / 100) * weekTotalMinutes);
};

const PROJECT_GROUP_LABELS: Record<number, string> = {
  0: 'Comerciales activos',
  1: 'Internos activos',
  2: 'En análisis',
};

/** Percentages by `{personId}-{projectId}`, without the cells at 0: a cell at 0 is no allocation. */
const withoutZeros = (state: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(state).filter(([, percentage]) => percentage !== 0));

const sameAllocations = (a: Record<string, number>, b: Record<string, number>): boolean => {
  const left = withoutZeros(a);
  const right = withoutZeros(b);
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
};

export interface WeeklyAllocationTableProps {
  /** «zona horaria del equipo» (JIKU_TIME_ZONE), given by the server. */
  readonly timeZone: string;
}

export function WeeklyAllocationTable({ timeZone }: WeeklyAllocationTableProps) {
  const [weekStart, setWeekStart] = useState(() => getCurrentWeekStart(timeZone));
  const [localAllocations, setLocalAllocations] = useState<Record<string, number>>({});
  const [isPreloaded, setIsPreloaded] = useState(false);
  // Set when the week shown was just saved (requirement 704): a week saved with every cell at 0 has no
  // allocations, but it was not opened, so it is not preloaded until it is opened again (ASG-10).
  const [savedHere, setSavedHere] = useState(false);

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

  // One stable change handler per cell (requirement 704): with them the memoized cells that did not change
  // are not rendered again when one percentage changes.
  const [cellHandlers] = useState(() => new Map<string, (value: number) => void>());
  const handlerFor = useCallback(
    (key: string) => {
      let handler = cellHandlers.get(key);
      if (!handler) {
        handler = (newPercentage: number) =>
          setLocalAllocations((prev) => ({ ...prev, [key]: newPercentage }));
        cellHandlers.set(key, handler);
      }
      return handler;
    },
    [cellHandlers]
  );

  const handleWeekChange = useCallback((newWeekStart: string) => {
    setWeekStart(newWeekStart);
    // What was shown belongs to the week left behind: the new week starts from its own data
    // or from its preload, never from the values of the week viewed before.
    setLocalAllocations({});
    setIsPreloaded(false);
    setSavedHere(false);
  }, []);

  const hoursPerDay = hoursPerDayData?.hoursPerDay ?? 6;

  const allocations = useMemo(() => weekData?.allocations ?? [], [weekData?.allocations]);
  const persons = useMemo(() => weekData?.persons ?? [], [weekData?.persons]);
  const rawProjects = useMemo(() => weekData?.projects ?? [], [weekData?.projects]);

  const sortedProjects = useMemo(() => {
    // The week brings each project's status and type (requirement 704): grouping needs no other read.
    const getGroup = (project: ProjectBasic): number => {
      if (project.status === 'activo' && project.type === 'comercial') return 0;
      if (project.status === 'activo') return 1;
      return 2;
    };

    const sorted = [...rawProjects].sort((a, b) => {
      const groupDiff = getGroup(a) - getGroup(b);
      if (groupDiff !== 0) return groupDiff;
      return a.name.localeCompare(b.name, 'es');
    });

    const groups: { label: string | null; projects: ProjectBasic[] }[] = [];
    let currentGroup = -1;
    for (const project of sorted) {
      const group = getGroup(project);
      if (group !== currentGroup) {
        currentGroup = group;
        groups.push({ label: PROJECT_GROUP_LABELS[group], projects: [project] });
      } else {
        groups[groups.length - 1].projects.push(project);
      }
    }

    return groups;
  }, [rawProjects]);

  const projects = rawProjects;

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
      const initial: Record<string, number> = {};
      allocations.forEach((alloc) => {
        const key = `${alloc.personId}-${alloc.projectId}`;
        initial[key] = minutesToPercentage(alloc.minutes, hoursPerDay);
      });
      setLocalAllocations(initial);
      setIsPreloaded(false);
    }
  }, [allocations, hoursPerDay]);

  useEffect(() => {
    if (
      shouldFetchPrevious &&
      previousWeekData?.allocations &&
      previousWeekData.allocations.length > 0
    ) {
      const preloadedState: Record<string, number> = {};
      previousWeekData.allocations.forEach((alloc) => {
        const key = `${alloc.personId}-${alloc.projectId}`;
        const percentage = minutesToPercentage(alloc.minutes, hoursPerDay);
        preloadedState[key] = percentage;
      });
      setLocalAllocations(preloadedState);
      setIsPreloaded(true);
    }
  }, [shouldFetchPrevious, previousWeekData, hoursPerDay]);

  const getPersonTotalFromLocal = useCallback(
    (personId: number): number => {
      return projects.reduce((sum, project) => {
        const key = `${personId}-${project.id}`;
        return sum + (localAllocations[key] ?? 0);
      }, 0);
    },
    [localAllocations, projects]
  );

  const getProjectTotalFromLocal = useCallback(
    (projectId: number): number => {
      return persons.reduce((sum, person) => {
        const key = `${person.id}-${projectId}`;
        const percentage = localAllocations[key] ?? 0;
        return sum + percentage;
      }, 0);
    },
    [localAllocations, persons]
  );

  const overallocatedPersons = useMemo(() => {
    const overallocated = new Set<number>();
    persons.forEach((person) => {
      const total = getPersonTotalFromLocal(person.id);
      if (total > 100) {
        overallocated.add(person.id);
      }
    });
    return overallocated;
  }, [persons, getPersonTotalFromLocal]);

  const hasChanges = useMemo(() => {
    const serverState: Record<string, number> = {};
    allocations.forEach((alloc) => {
      const key = `${alloc.personId}-${alloc.projectId}`;
      serverState[key] = minutesToPercentage(alloc.minutes, hoursPerDay);
    });

    // A cell at 0 is no allocation: emptying a cell the week did not have is no change, and a week
    // whose cells were all set to 0 and saved has nothing left to save (ASG-05, ASG-06).
    return !sameAllocations(localAllocations, serverState);
  }, [localAllocations, allocations, hoursPerDay]);

  const handleSave = useCallback(() => {
    const allocationItems: WeekAllocationSaveItem[] = [];

    Object.entries(localAllocations).forEach(([key, percentage]) => {
      if (percentage > 0) {
        const [personIdStr, projectIdStr] = key.split('-');
        const personId = parseInt(personIdStr, 10);
        const projectId = parseInt(projectIdStr, 10);
        const minutes = percentageToMinutes(percentage, hoursPerDay);

        allocationItems.push({ personId, projectId, minutes });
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
  }, [localAllocations, weekStart, hoursPerDay, saveMutation]);

  const renderCellContent = useCallback(
    (person: PersonBasic, project: ProjectBasic): React.ReactNode => {
      const key = `${person.id}-${project.id}`;
      const percentage = localAllocations[key] ?? 0;
      const isOverallocated = overallocatedPersons.has(person.id);

      if (isEditable) {
        return (
          <EditableCell
            key={key}
            personId={person.id}
            projectId={project.id}
            personName={`${person.firstName} ${person.lastName}`}
            projectName={project.name}
            value={percentage}
            onChange={handlerFor(key)}
            hoursPerDay={hoursPerDay}
            isOverallocated={isOverallocated}
          />
        );
      }

      const hours = (percentage / 100) * hoursPerDay * 5;

      return (
        <span
          className={cn(styles.readCell, {
            [styles.emptyCell]: percentage === 0,
            [styles.overallocatedText]: isOverallocated,
          })}
          style={{ background: cellTint(percentage) }}
        >
          <span className={styles.cellHours}>{formatHours(hours)}</span>
          <span className={styles.cellPct}>{formatPercentage(percentage)}</span>
        </span>
      );
    },
    [localAllocations, isEditable, hoursPerDay, overallocatedPersons, handlerFor]
  );

  const weekHours = hoursPerDay * 5;
  const capacityHours = weekHours * persons.length;
  const assignedHours = persons.reduce(
    (sum, person) => sum + (getPersonTotalFromLocal(person.id) / 100) * weekHours,
    0
  );
  const gridColumns = `232px repeat(${persons.length}, minmax(96px, 1fr)) 80px`;
  const rangeLabel = formatWeekRange(weekStartStrToDate(weekStart));
  const hasGrid = !isLoading && !isError && projects.length > 0;

  return (
    <div className={styles.container}>
      <ViewHeader
        variant="list"
        title="Asignación de tiempo"
        subtitle={
          <>
            <span>{rangeLabel}</span>
            {hasGrid && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <b className={styles.subFigure}>{formatHours(assignedHours)}</b> asignadas de{' '}
                  {formatHours(capacityHours)}
                </span>
              </>
            )}
          </>
        }
        actions={
          <WeekSwitcher
            rangeLabel={rangeLabel}
            isCurrentWeek={isCurrentWeek}
            onPrevious={() => handleWeekChange(getPreviousWeekStart(weekStart))}
            onCurrent={() => handleWeekChange(currentWeekStart)}
            onNext={() =>
              handleWeekChange(dateToWeekStartStr(addDays(weekStartStrToDate(weekStart), 7)))
            }
          />
        }
      />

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
              {persons.map((person) => {
                const total = getPersonTotalFromLocal(person.id);
                const hours = (total / 100) * weekHours;
                const over = total > 100;
                return (
                  <div
                    key={person.id}
                    role="columnheader"
                    aria-label={formatPersonName(person)}
                    className={cn(styles.colh, { [styles.colhOver]: over })}
                    title={`${person.firstName} ${person.lastName}`}
                  >
                    <span className={styles.colhName}>{formatPersonName(person)}</span>
                    <span className={styles.colhHours}>
                      {formatNumber(hours)} / {formatHours(weekHours)}
                    </span>
                    <span className={styles.meter} aria-hidden="true">
                      <i style={{ width: `${Math.min(100, total)}%` }} />
                    </span>
                  </div>
                );
              })}
              <div role="columnheader" className={cn(styles.headLabel, styles.headTotal)}>
                Total
              </div>
            </div>

            {sortedProjects.map((group) => {
              const groupHours = group.projects.reduce(
                (sum, project) => sum + (getProjectTotalFromLocal(project.id) / 100) * weekHours,
                0
              );
              return (
                <React.Fragment key={group.label ?? 'none'}>
                  <div role="row" className={styles.groupRow}>
                    <div role="cell" className={styles.group}>
                      <span>{group.label}</span>
                      <span className={styles.count}>{group.projects.length}</span>
                      <span className={styles.groupHours}>{formatHours(groupHours)}</span>
                    </div>
                  </div>
                  {group.projects.map((project) => {
                    const totalHours = (getProjectTotalFromLocal(project.id) / 100) * weekHours;
                    return (
                      <div key={project.id} role="row" className={cn(styles.row, styles.bodyRow)}>
                        <div role="rowheader" className={styles.projectName} title={project.name}>
                          {project.name}
                        </div>
                        {persons.map((person) => (
                          <div key={person.id} role="cell" className={styles.cellWrap}>
                            {renderCellContent(person, project)}
                          </div>
                        ))}
                        <div role="cell" className={styles.totalCell}>
                          {formatTotal(totalHours)}
                        </div>
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}

            <div role="row" className={cn(styles.row, styles.totalRow)}>
              <div role="rowheader" className={styles.totalLabel}>
                Total
              </div>
              {persons.map((person) => {
                const totalPercentage = getPersonTotalFromLocal(person.id);
                const totalHours = (totalPercentage / 100) * weekHours;
                return (
                  <div
                    key={person.id}
                    role="cell"
                    className={cn(styles.totalPerson, {
                      [styles.overallocatedText]: totalPercentage > 100,
                    })}
                  >
                    {formatPercentage(totalPercentage)} · {formatHours(totalHours)}
                  </div>
                );
              })}
              <div role="cell" className={styles.totalCell}>
                {formatHours(assignedHours)}
              </div>
            </div>
          </div>
        </div>
      )}

      {isEditable && hasGrid && (
        <div className={styles.saveButtonContainer}>
          <Button onClick={handleSave} loading={saveMutation.isPending} disabled={!hasChanges}>
            Guardar
          </Button>
        </div>
      )}
    </div>
  );
}
