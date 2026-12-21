import type { SidebarHoursResponse } from '../types/sidebar-hours.types';

/**
 * How long the browser waits for `GET /api/sidebar-hours` (HOR-E24: a read that does not answer
 * is a failed read). Above the route's own limit for the api reads, so the route answers first.
 */
export const SIDEBAR_HOURS_TIMEOUT_MS = 15_000;

/**
 * The own hours of the sidebar, from the gestor's route handler `GET /api/sidebar-hours`
 * (requirement 788), in the browser. A failed read, or one that does not answer within
 * `SIDEBAR_HOURS_TIMEOUT_MS`, throws: the sidebar shows nothing (HOR-E24). `signal` (TanStack
 * Query's) aborts it when the next screen reads again, so an unanswered read is never left open.
 */
export async function getSidebarHours(
  from: string,
  to: string,
  signal?: AbortSignal
): Promise<SidebarHoursResponse> {
  const params = new URLSearchParams({ from, to });
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error('GET /api/sidebar-hours did not answer')),
    SIDEBAR_HOURS_TIMEOUT_MS
  );
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch(`/api/sidebar-hours?${params.toString()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`GET /api/sidebar-hours answered ${response.status}`);
    return (await response.json()) as SidebarHoursResponse;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
