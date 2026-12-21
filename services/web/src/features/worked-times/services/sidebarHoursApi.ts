import type { SidebarHoursResponse } from '../types/sidebar-hours.types';

/**
 * The own hours of the sidebar, from the gestor's route handler `GET /api/sidebar-hours`
 * (requirement 788), in the browser. A failed read throws: the sidebar shows nothing (HOR-E24).
 */
export async function getSidebarHours(from: string, to: string): Promise<SidebarHoursResponse> {
  const params = new URLSearchParams({ from, to });
  const response = await fetch(`/api/sidebar-hours?${params.toString()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`GET /api/sidebar-hours answered ${response.status}`);
  return (await response.json()) as SidebarHoursResponse;
}
