import {
  groupObjectivesByRequirement,
  type ReportObjectiveEntry,
} from './groupObjectivesByRequirement';
import { addMinutesByDay, minutesByDay } from './reportColumns';
import type { UnworkedTimeReportDay } from '../types/unworked-time.types';
import type {
  ReportByPerson,
  ReportByProject,
  ReportDayMinutes,
  ReportPerson,
} from '../types/worked-time.types';

export const ABSENCE_CODE = 'AUS';

export type ReportRowIcon = 'requirement' | 'task';

/**
 * One row of «Reporte de horas» (HOR-28, HOR-30), whatever its level: its total, its minutes by day
 * and the rows it unfolds into.
 */
export interface ReportRow {
  readonly key: string;
  readonly label: string;
  /** The project's code, beside its name. */
  readonly code?: string;
  /** The line under a person's name: «3 proyectos». */
  readonly sub?: string;
  readonly icon?: ReportRowIcon;
  /** A person's row inside a project: drawn with their avatar. */
  readonly avatar?: boolean;
  readonly totalMinutes: number;
  readonly byDay: Record<string, number>;
  readonly children: readonly ReportRow[];
}

interface Entry {
  objectiveId: number | null;
  objectiveTitle: string | null;
  requirementId: number | null;
  requirementTitle: string | null;
  totalMinutes: number;
  days?: ReportDayMinutes[];
}

function sortByMinutesDesc<T extends { totalMinutes: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.totalMinutes - a.totalMinutes);
}

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// The label of the deepest destination: task > requirement > project only.
function entryLabel(entry: Entry): string {
  if (entry.objectiveTitle) return entry.objectiveTitle;
  if (entry.requirementTitle) return entry.requirementTitle;
  return 'Sin requisito/tarea';
}

function entryIcon(entry: Entry): ReportRowIcon | undefined {
  if (entry.objectiveTitle) return 'task';
  if (entry.requirementTitle) return 'requirement';
  return undefined;
}

/** A row that sums its children: its total and its days are theirs. */
function parentRow(base: Omit<ReportRow, 'totalMinutes' | 'byDay'>): ReportRow {
  const byDay: Record<string, number> = {};
  let totalMinutes = 0;
  for (const child of base.children) {
    addMinutesByDay(byDay, child.byDay);
    totalMinutes += child.totalMinutes;
  }
  return { ...base, totalMinutes, byDay, children: sortByMinutesDesc(base.children) };
}

function personLeaf(key: string, person: ReportPerson): ReportRow {
  return {
    key: `${key}-person-${person.personId}`,
    label: `${person.personFirstName} ${person.personLastName}`,
    avatar: true,
    totalMinutes: person.totalMinutes,
    byDay: minutesByDay(person.days),
    children: [],
  };
}

/**
 * The destinations of a project, grouped as the report always did (S-070): each requirement with
 * its tasks and its hours with no task («Sin tarea»), «Tareas sin requisito», and the hours of the
 * project only. `leafChildren` gives what a destination unfolds into (its persons, in the view by
 * project).
 */
function destinationRows<T extends ReportObjectiveEntry & { days?: ReportDayMinutes[] }>(
  key: string,
  objectives: T[],
  leafChildren: (entryKey: string, entry: T) => ReportRow[]
): ReportRow[] {
  const { requirementGroups, noRequirementTasks, soloProjectEntries } =
    groupObjectivesByRequirement(objectives);

  const entryRow = (entryKey: string, entry: T, label = entryLabel(entry)): ReportRow => ({
    key: entryKey,
    label,
    icon: label === 'Sin tarea' ? undefined : entryIcon(entry),
    totalMinutes: entry.totalMinutes,
    byDay: minutesByDay(entry.days),
    children: sortByMinutesDesc(leafChildren(entryKey, entry)),
  });

  const rows: ReportRow[] = [];
  for (const group of requirementGroups) {
    const reqKey = `${key}-req-${group.requirementId}`;
    const tasks = sortByMinutesDesc(group.tasks).map((task) =>
      entryRow(`${reqKey}-obj-${task.objectiveId}`, task)
    );
    // «Sin tarea» goes after the tasks of its requirement.
    const direct = group.directEntry && group.direct > 0 ? [group.directEntry] : [];
    const directRows = direct.map((entry) => entryRow(`${reqKey}-direct`, entry, 'Sin tarea'));
    const byDay: Record<string, number> = {};
    for (const row of [...tasks, ...directRows]) addMinutesByDay(byDay, row.byDay);
    rows.push({
      key: reqKey,
      label: group.requirementTitle,
      icon: 'requirement',
      totalMinutes: group.direct + group.tasks.reduce((sum, t) => sum + t.totalMinutes, 0),
      byDay,
      children: [...tasks, ...directRows],
    });
  }
  if (noRequirementTasks.length > 0) {
    const noReqKey = `${key}-no-requirement`;
    rows.push(
      parentRow({
        key: noReqKey,
        label: 'Tareas sin requisito',
        icon: 'task',
        children: noRequirementTasks.map((task) =>
          entryRow(`${noReqKey}-obj-${task.objectiveId}`, task)
        ),
      })
    );
  }
  for (const entry of soloProjectEntries) rows.push(entryRow(`${key}-obj-none-req-none`, entry));
  return sortByMinutesDesc(rows);
}

/** The absences of a person by reason, each with its days (HOR-16, HOR-30). */
function reasonRows(
  key: string,
  days: readonly UnworkedTimeReportDay[],
  reasonLabels: Record<string, string>
): ReportRow[] {
  const byReason = new Map<string, { totalMinutes: number; byDay: Record<string, number> }>();
  for (const day of days) {
    for (const entry of day.entries) {
      const reason = byReason.get(entry.reason) ?? { totalMinutes: 0, byDay: {} };
      reason.totalMinutes += entry.minutes;
      reason.byDay[day.date] = (reason.byDay[day.date] ?? 0) + entry.minutes;
      byReason.set(entry.reason, reason);
    }
  }
  return sortByMinutesDesc(
    Array.from(byReason.entries()).map(([reason, value]) => ({
      key: `${key}-${reason}`,
      label: reasonLabels[reason] ?? reason,
      totalMinutes: value.totalMinutes,
      byDay: value.byDay,
      children: [],
    }))
  );
}

/**
 * The rows of the view «Por persona» (HOR-30): a person unfolds into their projects and their row
 * «Ausencias» (by reason, last), each project into its requirements and tasks.
 */
export function personRows(
  data: readonly ReportByPerson[],
  absencesByPerson: Map<number, UnworkedTimeReportDay[]> | undefined,
  reasonLabels: Record<string, string>
): ReportRow[] {
  return sortByMinutesDesc(data).map((person) => {
    const personKey = `person-${person.personId}`;
    const projects = sortByMinutesDesc(
      person.projects.filter((p) => p.projectCode !== ABSENCE_CODE)
    ).map((project) => {
      const projectKey = `${personKey}-project-${project.projectId}`;
      return {
        key: projectKey,
        label: project.projectName,
        code: project.projectCode,
        totalMinutes: project.totalMinutes,
        byDay: minutesByDay(project.days),
        children: destinationRows(projectKey, project.objectives, () => []),
      };
    });
    const absence = person.projects.find((p) => p.projectCode === ABSENCE_CODE);
    const absences: ReportRow[] = absence
      ? [
          {
            key: `${personKey}-absences`,
            label: 'Ausencias',
            totalMinutes: absence.totalMinutes,
            byDay: minutesByDay(absence.days),
            children: reasonRows(
              `${personKey}-absences`,
              absencesByPerson?.get(person.personId) ?? [],
              reasonLabels
            ),
          },
        ]
      : [];
    return {
      key: personKey,
      label: `${person.personFirstName} ${person.personLastName}`,
      sub: countLabel(projects.length, 'proyecto', 'proyectos'),
      totalMinutes: person.totalMinutes,
      byDay: minutesByDay(person.days),
      children: [...projects, ...absences],
    };
  });
}

/**
 * The rows of the view «Por proyecto» (HOR-30): a project unfolds into its requirements or tasks,
 * and each of them into its persons; the hours with neither, into «Sin requisito/tarea».
 */
export function projectRows(data: readonly ReportByProject[]): ReportRow[] {
  return sortByMinutesDesc(data).map((project) => {
    const projectKey = `project-${project.projectId}`;
    const children = destinationRows(projectKey, project.objectives, (entryKey, entry) =>
      entry.persons.map((person) => personLeaf(entryKey, person))
    );
    if (project.persons.length > 0) {
      const noObjKey = `${projectKey}-no-objective`;
      children.push(
        parentRow({
          key: noObjKey,
          label: 'Sin requisito/tarea',
          children: project.persons.map((person) => personLeaf(noObjKey, person)),
        })
      );
    }
    return {
      key: projectKey,
      label: project.projectName,
      code: project.projectCode,
      totalMinutes: project.totalMinutes,
      byDay: minutesByDay(project.days),
      children,
    };
  });
}
