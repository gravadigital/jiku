import type { PersonBasic, ProjectBasic } from '../types/time-allocation.types';

/** The minutes of each cell, by `{personId}-{projectId}`; a missing cell is 0. */
export type CellMinutes = Readonly<Record<string, number>>;

export const cellKey = (personId: number, projectId: number): string => `${personId}-${projectId}`;

export type GroupKey = 'commercial' | 'internal' | 'analysis';

export const GROUP_LABELS: Record<GroupKey, string> = {
  commercial: 'Comerciales activos',
  internal: 'Internos activos',
  analysis: 'En análisis',
};

const GROUP_ORDER: GroupKey[] = ['commercial', 'internal', 'analysis'];

/** ASG-04: «Comerciales activos», «Internos activos» (the other active ones) and «En análisis». */
export const groupOf = (project: ProjectBasic): GroupKey => {
  if (project.status === 'activo' && project.type === 'comercial') return 'commercial';
  if (project.status === 'activo') return 'internal';
  return 'analysis';
};

export interface AllocationFilters {
  /** «Buscar proyecto»: in the name or the code, without case (ASG-12). */
  readonly search: string;
  /** «Tipo de proyecto»: several types add up; none is no filter. */
  readonly types: readonly string[];
  /** «Persona»: only their columns; none is every person. */
  readonly personIds: readonly number[];
  /** «Solo con asignación»: only the projects with hours of a person shown. */
  readonly onlyAssigned: boolean;
}

export const NO_FILTERS: AllocationFilters = {
  search: '',
  types: [],
  personIds: [],
  onlyAssigned: false,
};

export interface ProjectGroup {
  readonly key: GroupKey;
  readonly label: string;
  readonly projects: readonly ProjectBasic[];
  /** Minutes of the projects shown, of the people shown (ASG-04, ASG-13). */
  readonly minutes: number;
}

export interface AllocationView {
  readonly persons: readonly PersonBasic[];
  readonly groups: readonly ProjectGroup[];
  /** Minutes of the projects and people shown (ASG-02, ASG-13). */
  readonly minutes: number;
}

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export const matchesSearch = (project: ProjectBasic, search: string): boolean => {
  const needle = normalize(search.trim());
  if (needle === '') return true;
  return normalize(project.name).includes(needle) || normalize(project.code ?? '').includes(needle);
};

export const projectMinutes = (
  cells: CellMinutes,
  projectId: number,
  persons: readonly PersonBasic[]
): number => persons.reduce((sum, person) => sum + (cells[cellKey(person.id, projectId)] ?? 0), 0);

export const personMinutes = (
  cells: CellMinutes,
  personId: number,
  projects: readonly ProjectBasic[]
): number =>
  projects.reduce((sum, project) => sum + (cells[cellKey(personId, project.id)] ?? 0), 0);

/**
 * What the grid shows with the search and the filters (ASG-12, ASG-13): the people chosen (or all),
 * and in each group, ordered by name (ASG-04), the projects that match. A group with no project
 * left is not shown.
 */
export function allocationView(
  persons: readonly PersonBasic[],
  projects: readonly ProjectBasic[],
  cells: CellMinutes,
  filters: AllocationFilters
): AllocationView {
  const shownPersons =
    filters.personIds.length === 0
      ? persons
      : persons.filter((person) => filters.personIds.includes(person.id));

  const shownProjects = projects.filter(
    (project) =>
      matchesSearch(project, filters.search) &&
      (filters.types.length === 0 || filters.types.includes(project.type)) &&
      (!filters.onlyAssigned || projectMinutes(cells, project.id, shownPersons) > 0)
  );

  const groups: ProjectGroup[] = [];
  for (const key of GROUP_ORDER) {
    const inGroup = shownProjects
      .filter((project) => groupOf(project) === key)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (inGroup.length === 0) continue;
    const minutes = inGroup.reduce(
      (sum, project) => sum + projectMinutes(cells, project.id, shownPersons),
      0
    );
    groups.push({ key, label: GROUP_LABELS[key], projects: inGroup, minutes });
  }

  return {
    persons: shownPersons,
    groups,
    minutes: groups.reduce((sum, group) => sum + group.minutes, 0),
  };
}
