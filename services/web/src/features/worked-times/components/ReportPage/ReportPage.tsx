'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Loader } from '@/shared/components/ui/Loader';
import { ViewHeader } from '@/shared/components/ui/ViewHeader';
import { formatMinutes } from '@/shared/utils/format-minutes';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { useReportByPerson } from '../../hooks/useReportByPerson';
import { useReportByProject } from '../../hooks/useReportByProject';
import { useUnworkedTimesReasons } from '../../hooks/useUnworkedTimesReasons';
import { useUnworkedTimesReportByPersons } from '../../hooks/useUnworkedTimesReportByPersons';
import { formatPeriod, periodRange } from '../../utils/periods';
import { filterReportByPerson, filterReportByProject } from '../../utils/projectTypeFilter';
import { HierarchicalTable } from '../HierarchicalTable';
import { PeriodFilter } from '../PeriodFilter';
import { ProjectTypeFilterDropdown } from '../ProjectTypeFilterDropdown';
import { SummaryCards } from '../SummaryCards';
import { ViewToggle } from '../ViewToggle';
import styles from './ReportPage.module.scss';
import type { ReportView } from '../ViewToggle';
import type { ProjectType } from '@/features/projects/types/project.types';

/** `timeZone`: «zona horaria del equipo», given by the server page (HOR-16, requirement 708). */
export function ReportPage({ timeZone = DEFAULT_TIME_ZONE }: { readonly timeZone?: string }) {
  // HOR-16 (requirement 708): opens on «Esta semana» of the team time zone.
  const initialRange = useMemo(() => periodRange('this-week', timeZone), [timeZone]);
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [activeView, setActiveView] = useState<ReportView>('by-person');
  const [selectedProjectTypes, setSelectedProjectTypes] = useState<ProjectType[]>([]);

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

  const handleProjectTypeFilterChange = useCallback((types: ProjectType[]) => {
    setSelectedProjectTypes(types);
  }, []);

  const shownData = activeView === 'by-person' ? filteredByPerson : filteredByProject;
  const loadedMinutes = (shownData ?? []).reduce((sum, row) => sum + row.totalMinutes, 0);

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
                  <b className={styles.subFigure}>{formatMinutes(loadedMinutes)}</b> cargadas
                </span>
              </>
            )}
          </>
        }
      />

      <div className={styles.controls} role="toolbar" aria-label="Opciones del reporte">
        <PeriodFilter
          dateFrom={dateFrom}
          dateTo={dateTo}
          onPeriodChange={handlePeriodChange}
          timeZone={timeZone}
        />
        <ViewToggle activeView={activeView} onViewChange={handleViewChange} />
        <ProjectTypeFilterDropdown
          value={selectedProjectTypes}
          onChange={handleProjectTypeFilterChange}
        />
      </div>

      {activeQuery.isLoading ? (
        <div className={styles.loading}>
          <Loader />
        </div>
      ) : (
        <>
          <SummaryCards
            dataByPerson={filteredByPerson}
            dataByProject={filteredByProject}
            activeView={activeView}
          />
          <HierarchicalTable
            dataByPerson={filteredByPerson}
            dataByProject={filteredByProject}
            activeView={activeView}
            absencesByPerson={absencesByPerson}
            reasonLabels={reasonLabels}
          />
        </>
      )}
    </div>
  );
}
