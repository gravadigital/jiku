import { addMinutesByDay, minutesByDay, periodDates } from './reportColumns';
import { ABSENCE_CODE } from './reportRows';
import type { ReportView } from '../components/ViewToggle';
import type { ReportByPerson, ReportByProject } from '../types/worked-time.types';

/**
 * «Exportar CSV» of «Reporte de horas» (HOR-32, DEC-42, DEC-43): built in the browser from what the
 * table shows — period, view, type filter and search —, whether its rows are unfolded or not.
 */

const SEPARATOR = ';';
const LINE_END = '\r\n';
const BOM = '﻿';

/** `reporte-de-horas-por-persona-2026-10-19-2026-10-25.csv`. */
export function reportCsvFileName(view: ReportView, dateFrom: string, dateTo: string): string {
  const grouping = view === 'by-person' ? 'por-persona' : 'por-proyecto';
  return `reporte-de-horas-${grouping}-${dateFrom}-${dateTo}.csv`;
}

/** Hours with two decimals and a decimal comma («7,50»); a day without loads, `0`. */
export function csvHours(minutes: number): string {
  if (minutes === 0) return '0';
  return (minutes / 60).toFixed(2).replace('.', ',');
}

/**
 * A field as a spreadsheet reads it: quoted when it carries the separator, a quote or a line break;
 * a text a spreadsheet would run as a formula (`=`, `+`, `-`, `@`, tab, carriage return at the
 * start) is prefixed with an apostrophe, so a name never runs as one.
 */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

interface CsvLine {
  readonly person: string;
  readonly project: string;
  readonly code: string;
  readonly totalMinutes: number;
  readonly byDay: Record<string, number>;
}

function byMinutesDesc<T extends { totalMinutes: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.totalMinutes - a.totalMinutes);
}

/** View by person: one line per person and project, the absences as «Ausencia» `AUS`, last. */
function personLines(data: readonly ReportByPerson[]): CsvLine[] {
  return byMinutesDesc(data).flatMap((person) => {
    const name = `${person.personFirstName} ${person.personLastName}`;
    const projects = byMinutesDesc(person.projects.filter((p) => p.projectCode !== ABSENCE_CODE));
    const absences = person.projects.filter((p) => p.projectCode === ABSENCE_CODE);
    return [...projects, ...absences].map((project) => ({
      person: name,
      project: project.projectName,
      code: project.projectCode,
      totalMinutes: project.totalMinutes,
      byDay: minutesByDay(project.days),
    }));
  });
}

/** View by project: one line per project and person, with all of that person's hours on it. */
function projectLines(data: readonly ReportByProject[]): CsvLine[] {
  return byMinutesDesc(data).flatMap((project) => {
    const persons = new Map<
      number,
      { name: string; totalMinutes: number; byDay: Record<string, number> }
    >();
    const people = [...project.objectives.flatMap((o) => o.persons), ...project.persons];
    for (const person of people) {
      const line = persons.get(person.personId) ?? {
        name: `${person.personFirstName} ${person.personLastName}`,
        totalMinutes: 0,
        byDay: {},
      };
      line.totalMinutes += person.totalMinutes;
      addMinutesByDay(line.byDay, minutesByDay(person.days));
      persons.set(person.personId, line);
    }
    return byMinutesDesc(Array.from(persons.values())).map((person) => ({
      person: person.name,
      project: project.projectName,
      code: project.projectCode,
      totalMinutes: person.totalMinutes,
      byDay: person.byDay,
    }));
  });
}

/** The file's text, with its BOM: header and one line per person and project, CRLF. */
export function reportCsv(
  view: ReportView,
  data: readonly ReportByPerson[] | readonly ReportByProject[],
  dateFrom: string,
  dateTo: string
): string {
  const dates = periodDates(dateFrom, dateTo);
  const header = [
    'Persona',
    'Proyecto',
    'Código',
    ...dates.map((d) => d.split('-').reverse().join('/')),
    'Total',
  ];
  const lines =
    view === 'by-person'
      ? personLines(data as readonly ReportByPerson[])
      : projectLines(data as readonly ReportByProject[]);
  const rows = lines.map((line) => [
    csvField(line.person),
    csvField(line.project),
    csvField(line.code),
    ...dates.map((date) => csvHours(line.byDay[date] ?? 0)),
    csvHours(line.totalMinutes),
  ]);
  return (
    BOM +
    [header.map(csvField), ...rows].map((row) => row.join(SEPARATOR)).join(LINE_END) +
    LINE_END
  );
}

/** Hands the file to the browser as a download. */
export function downloadCsv(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
