/**
 * Fired by the sidebar's missing-hours alert (HOR-25): «Carga de horas» goes back to its default
 * day, the team's current one, also when it is already the open screen (a link to the same route
 * does not remount it).
 */
export const OPEN_WORKED_TIMES_EVENT = 'jiku:open-worked-times';

export function announceOpenWorkedTimes(): void {
  window.dispatchEvent(new Event(OPEN_WORKED_TIMES_EVENT));
}
