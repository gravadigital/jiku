'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { useProjects } from '@/features/projects/hooks/useProjects';
import {
  FilterToken,
  FiltersButton,
  FilteringBy,
  SearchBox,
} from '@/features/requirements/components/WorkKit/ListBar';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Loader } from '@/shared/components/ui/Loader';
import { ViewHeader } from '@/shared/components/ui/ViewHeader';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { useReportByPerson } from '../../hooks/useReportByPerson';
import { useReportByProject } from '../../hooks/useReportByProject';
import { useUnworkedTimesReasons } from '../../hooks/useUnworkedTimesReasons';
import { useUnworkedTimesReportByPersons } from '../../hooks/useUnworkedTimesReportByPersons';
import { teamToday } from '../../utils/days';
import { formatPeriod, periodRange } from '../../utils/periods';
import { filterReportByPerson, filterReportByProject } from '../../utils/projectTypeFilter';
import { formatDecimalHours, formatHoursValue, reportColumns } from '../../utils/reportColumns';
import { downloadCsv, reportCsv, reportCsvFileName } from '../../utils/reportCsv';
import { personRows, projectRows } from '../../utils/reportRows';
import { searchReportByPerson, searchReportByProject } from '../../utils/reportSearch';
import { HierarchicalTable } from '../HierarchicalTable';
import { PeriodFilter } from '../PeriodFilter';
import { SummaryCards } from '../SummaryCards';
import { ViewToggle } from '../ViewToggle';
import styles from './ReportPage.module.scss';
import type { ReportView } from '../ViewToggle';
import type { ProjectType } from '@/features/projects/types/project.types';

/** The project types of the panel «Filtros» (HOR-17). */
const PROJECT_TYPE_OPTIONS: readonly { label: string; value: ProjectType }[] = [
  { label: 'Comercial', value: 'comercial' },
  { label: 'Interno', value: 'interno' },
  { label: 'Investigación', value: 'investigacion' },
  { label: 'Propuesta', value: 'propuesta' },
];

const countLabel = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** `timeZone`: «zona horaria del equipo», given by the server page (HOR-16, requirement 708). */
export function ReportPage({ timeZone = DEFAULT_TIME_ZONE }: { readonly timeZone?: string }) {
  // HOR-16 (requirement 708): opens on «Esta semana» of the team time zone.
  const initialRange = useMemo(() => periodRange('this-week', timeZone), [timeZone]);
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [activeView, setActiveView] = useState<ReportView>('by-person');
  const [selectedProjectTypes, setSelectedProjectTypes] = useState<ProjectType[]>([]);
  // HOR-31: the text stays when the period or the view change.
  const [search, setSearch] = useState('');

  const byPerson = useReportByPerson({
    dateFrom,
    dateTo,
    enabled: activeView === 'by-person',
  });

  const byProject = useReportByProject({
    dateFrom,
    dateTo,
    enabled: activeView === 'by-project',
  });

  const activeQuery = activeView === 'by-person' ? byPerson : byProject;

  const { data: projects = [] } = useProjects();
  const projectTypeMap = useMemo(() => {
    const map = new Map<number, ProjectType>();
    projects.forEach((project) => {
      if (project.id !== undefined) map.set(project.id, project.type);
    });
    return map;
  }, [projects]);

  const filteredByPerson = useMemo(
    () => filterReportByPerson(byPerson.data, projectTypeMap, selectedProjectTypes),
    [byPerson.data, projectTypeMap, selectedProjectTypes]
  );

  const filteredByProject = useMemo(
    () => filterReportByProject(byProject.data, projectTypeMap, selectedProjectTypes),
    [byProject.data, projectTypeMap, selectedProjectTypes]
  );

  // HOR-31: the search applies to what was received, after the type filter.
  const shownByPerson = useMemo(
    () => searchReportByPerson(filteredByPerson, search),
    [filteredByPerson, search]
  );
  const shownByProject = useMemo(
    () => searchReportByProject(filteredByProject, search),
    [filteredByProject, search]
  );

  const personIds = useMemo(() => byPerson.data?.map((p) => p.personId) ?? [], [byPerson.data]);

  const { data: reasons = [] } = useUnworkedTimesReasons();
  const reasonLabels = useMemo(
    () => Object.fromEntries(reasons.map((r) => [r.value, r.label])),
    [reasons]
  );

  const absencesByPerson = useUnworkedTimesReportByPersons({
    dateFrom,
    dateTo,
    personIds,
    enabled: activeView === 'by-person',
  });

  // DEC-35: the minimum of the red is «horas por día», the same one of «Carga de horas».
  const { data: hoursPerDayData } = useHoursPerDay();
  const hoursPerDay = hoursPerDayData?.hoursPerDay;

  useEffect(() => {
    if (activeQuery.isError) {
      toast.error('Error al cargar los datos del reporte');
    }
  }, [activeQuery.isError]);

  const handlePeriodChange = useCallback((newFrom: string, newTo: string) => {
    setDateFrom(newFrom);
    setDateTo(newTo);
  }, []);

  const handleViewChange = useCallback((view: ReportView) => {
    setActiveView(view);
  }, []);

  const columns = useMemo(() => reportColumns(dateFrom, dateTo), [dateFrom, dateTo]);
  const rows = useMemo(
    () =>
      activeView === 'by-person'
        ? personRows(shownByPerson ?? [], absencesByPerson, reasonLabels)
        : projectRows(shownByProject ?? []),
    [activeView, shownByPerson, shownByProject, absencesByPerson, reasonLabels]
  );
  const unsearchedCount =
    (activeView === 'by-person' ? filteredByPerson : filteredByProject)?.length ?? 0;
  const loadedMinutes = rows.reduce((sum, row) => sum + row.totalMinutes, 0);

  // HOR-29: in the view by person, without a type filter, with day columns, once the minimum is known.
  const marksShortDays =
    activeView === 'by-person' &&
    selectedProjectTypes.length === 0 &&
    columns.some((column) => column.day !== null) &&
    hoursPerDay != null;
  const shortDays = marksShortDays
    ? {
        minimumMinutes: hoursPerDay * 60,
        today: teamToday(timeZone),
        hoursLabel: formatHoursValue(hoursPerDay),
      }
    : null;

  const exportCsv = () => {
    const data = activeView === 'by-person' ? (shownByPerson ?? []) : (shownByProject ?? []);
    downloadCsv(
      reportCsvFileName(activeView, dateFrom, dateTo),
      reportCsv(activeView, data, dateFrom, dateTo)
    );
  };

  const typeLabel = (type: ProjectType) =>
    PROJECT_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;

  const renderTable = () => {
    if (rows.length > 0) {
      return (
        <>
          <HierarchicalTable
            rows={rows}
            columns={columns}
            first={activeView === 'by-person' ? 'Persona' : 'Proyecto'}
            footLabel={`Total · ${
              activeView === 'by-person'
                ? countLabel(rows.length, 'persona', 'personas')
                : countLabel(rows.length, 'proyecto', 'proyectos')
            }`}
            shortDays={shortDays}
          />
          {shortDays && (
            <span className={styles.caption}>
              <span className={styles.captionLow}>En rojo:</span> días hábiles con menos de{' '}
              {shortDays.hoursLabel} h cargadas.
            </span>
          )}
        </>
      );
    }
    // HOR-E26: the search leaves nothing of what the period and the filter have.
    if (search.trim() !== '' && unsearchedCount > 0) {
      return (
        <EmptyState
          variant="filtered"
          message={`No hay resultados para «${search.trim()}»`}
          exit={{ label: 'Limpiar búsqueda', onClick: () => setSearch('') }}
        />
      );
    }
    return <EmptyState variant="list" message="No hay horas registradas para este período" />;
  };

  return (
    <div className={styles.container}>
      <ViewHeader
        variant="list"
        title="Reporte de horas"
        subtitle={
          <>
            <span>{formatPeriod(dateFrom, dateTo)}</span>
            {!activeQuery.isLoading && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <b className={styles.subFigure}>{formatDecimalHours(loadedMinutes)}</b> cargadas
                </span>
              </>
            )}
          </>
        }
        actions={
          // HOR-32, HOR-E25: the file of what the table shows; disabled with no rows.
          <Button
            variant="tertiary"
            iconName="download"
            onClick={exportCsv}
            disabled={activeQuery.isLoading || rows.length === 0}
          >
            Exportar CSV
          </Button>
        }
      />

      <div className={styles.bars}>
        <div className={styles.controls} role="toolbar" aria-label="Opciones del reporte">
          <PeriodFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onPeriodChange={handlePeriodChange}
            timeZone={timeZone}
          />
          <ViewToggle activeView={activeView} onViewChange={handleViewChange} />
          <SearchBox
            label="Buscar persona o proyecto"
            placeholder="Buscar persona o proyecto"
            value={search}
            onSearch={setSearch}
          />
          <FiltersButton
            // HOR-17, DEC-62: the panel has one group; the types chosen in it do not add up.
            activeCount={selectedProjectTypes.length > 0 ? 1 : 0}
            groups={[
              {
                key: 'type',
                label: 'Tipo de proyecto',
                options: PROJECT_TYPE_OPTIONS,
                selected: selectedProjectTypes,
                multiple: true,
                onChange: (selected) => setSelectedProjectTypes(selected as ProjectType[]),
              },
            ]}
          />
        </div>
        {selectedProjectTypes.length > 0 && (
          <FilteringBy onClear={() => setSelectedProjectTypes([])}>
            {selectedProjectTypes.map((type) => (
              <FilterToken
                key={type}
                name="Tipo"
                value={typeLabel(type)}
                onRemove={() =>
                  setSelectedProjectTypes((current) => current.filter((t) => t !== type))
                }
              />
            ))}
          </FilteringBy>
        )}
      </div>

      {activeQuery.isLoading ? (
        <div className={styles.loading}>
          <Loader />
        </div>
      ) : (
        <>
          <SummaryCards
            dataByPerson={shownByPerson}
            dataByProject={shownByProject}
            activeView={activeView}
          />
          {renderTable()}
        </>
      )}
    </div>
  );
}
