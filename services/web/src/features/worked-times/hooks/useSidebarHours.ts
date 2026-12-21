'use client';

import { useEffect, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { usePersons } from '@/features/auth/hooks/usePersons';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { getWindowDates } from '../utils/days';
import { sidebarHours, type SidebarHours } from '../utils/sidebarHours';
import { useUnworkedTimesReport } from './useUnworkedTimesReport';
import { useWorkedTimesRange } from './useWorkedTimesRange';

/**
 * The own hours the sidebar shows (HOR-24, HOR-25, HOR-26), with the reads «Carga de horas» uses
 * for its selector (HOR-07, AUS-08, HOR-19) and the same query keys: a load, an edit or a delete
 * (their mutations invalidate those keys) recalculates it without reloading the page (HOR-27).
 *
 * Always the Persona of whoever uses the gestor, administrator included (DEC-39). `null` — the
 * sidebar shows nothing of this — without a linked Persona or when it must not load hours
 * (HOR-E23), while the reads arrive, and when any of them fails (HOR-E24). Every screen opened
 * (a new pathname) reads everything again, so a failed read is retried there.
 */
export function useSidebarHours(timeZone: string): SidebarHours | null {
  const pathname = usePathname();
  const { data: session } = useSession();
  const zitadelId = session?.user?.zitadelId;

  const personsQuery = usePersons({ enabled: !!zitadelId });
  const person = zitadelId ? personsQuery.data?.find((p) => p.userId === zitadelId) : undefined;
  const personId = person?.mustChargeWorkedTime === true ? (person.id ?? 0) : 0;

  // The days of the selector of «Carga de horas» (HOR-08), counted again on each screen: the
  // team's day may have changed since the last one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const windowDates = useMemo(() => getWindowDates(timeZone), [timeZone, pathname]);

  const hoursPerDayQuery = useHoursPerDay({ enabled: personId > 0 });
  const workedQuery = useWorkedTimesRange(windowDates, personId);
  const unworkedQuery = useUnworkedTimesReport({
    dateFrom: windowDates[0],
    dateTo: windowDates[windowDates.length - 1],
    personId: personId || undefined,
  });

  // HOR-27, HOR-E24: on opening another screen, read everything again.
  const lastPathname = useRef(pathname);
  const { refetch: refetchPersons } = personsQuery;
  const { refetch: refetchHoursPerDay } = hoursPerDayQuery;
  const { refetch: refetchWorked } = workedQuery;
  const { refetch: refetchUnworked } = unworkedQuery;
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (!zitadelId) return;
    void refetchPersons();
    if (personId > 0) {
      void refetchHoursPerDay();
      void refetchWorked();
      void refetchUnworked();
    }
  }, [pathname, zitadelId, personId, refetchPersons, refetchHoursPerDay, refetchWorked, refetchUnworked]);

  return useMemo(() => {
    if (personId === 0 || personsQuery.isError) return null;
    const queries = [hoursPerDayQuery, workedQuery, unworkedQuery];
    if (queries.some((q) => q.isError || q.data === undefined)) return null;

    const dailyMinutes: Record<string, number> = {};
    for (const entry of workedQuery.data ?? []) {
      const date = entry.date.slice(0, 10);
      dailyMinutes[date] = (dailyMinutes[date] ?? 0) + entry.minutes;
    }
    for (const day of unworkedQuery.data ?? []) {
      dailyMinutes[day.date] = (dailyMinutes[day.date] ?? 0) + day.totalMinutes;
    }
    const minimumMinutes = (hoursPerDayQuery.data?.hoursPerDay ?? 0) * 60;
    return sidebarHours(windowDates, dailyMinutes, minimumMinutes);
  }, [personId, personsQuery.isError, hoursPerDayQuery, workedQuery, unworkedQuery, windowDates]);
}
