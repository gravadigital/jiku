/**
 * What `GET /api/sidebar-hours` answers (requirement 788): «horas por día» and the worked plus
 * absence minutes of each day of the range that has any, for the own Persona; `null` when the
 * sidebar shows nothing of this (HOR-E23).
 */
export type SidebarHoursResponse = {
  readonly hoursPerDay: number;
  readonly minutesByDay: Record<string, number>;
} | null;
