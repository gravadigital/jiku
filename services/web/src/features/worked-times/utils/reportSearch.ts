import type { ReportByPerson, ReportByProject } from '../types/worked-time.types';

/** Lower case and without accents: «José» and «jose» match (HOR-31). */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function contains(value: string, needle: string): boolean {
  return normalizeSearch(value).includes(needle);
}

/** HOR-31, view by person: the persons whose first or last name contains the text. */
export function searchReportByPerson(
  data: ReportByPerson[] | undefined,
  text: string
): ReportByPerson[] | undefined {
  const needle = normalizeSearch(text);
  if (!data || needle === '') return data;
  return data.filter(
    (person) => contains(person.personFirstName, needle) || contains(person.personLastName, needle)
  );
}

/** HOR-31, view by project: the projects whose name or code contains the text. */
export function searchReportByProject(
  data: ReportByProject[] | undefined,
  text: string
): ReportByProject[] | undefined {
  const needle = normalizeSearch(text);
  if (!data || needle === '') return data;
  return data.filter(
    (project) => contains(project.projectName, needle) || contains(project.projectCode, needle)
  );
}
