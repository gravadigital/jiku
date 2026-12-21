'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { getSidebarHours } from '../services/sidebarHoursApi';
import { getWindowDates } from '../utils/days';
import { sidebarHours, type SidebarHours } from '../utils/sidebarHours';

/**
 * The key of the sidebar's own hours. Under `worked-times`, so every mutation of worked times
 * (their hooks invalidate that prefix) recalculates it; the absence hooks invalidate it by name.
 */
export const SIDEBAR_HOURS_KEY = ['worked-times', 'sidebar'] as const;

/**
 * The own hours the sidebar shows (HOR-24, HOR-25, HOR-26), read for the days of the selector of
 * «Carga de horas» (HOR-08) in the team time zone. Always the Persona of whoever uses the gestor,
 * administrator included (DEC-39): the route handler finds it from the session.
 *
 * `null` — the sidebar shows nothing of this — without a linked Persona that must load hours
 * (HOR-E23), while the read arrives, and when it fails (HOR-E24). Every screen opened (a new
 * pathname) reads again (HOR-27), so a failed read is retried there; a load, an edit or a delete
 * of hours or absences recalculates it without reloading (their mutations invalidate the key).
 */
export function useSidebarHours(timeZone: string): SidebarHours | null {
  const pathname = usePathname();
  const { data: session } = useSession();
  const signedIn = !!session?.user?.zitadelId;

  // Counted again on each screen: the team's day may have changed since the last one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const windowDates = useMemo(() => getWindowDates(timeZone), [timeZone, pathname]);
  const from = windowDates[0];
  const to = windowDates[windowDates.length - 1];

  const query = useQuery({
    queryKey: [...SIDEBAR_HOURS_KEY, from, to],
    queryFn: () => getSidebarHours(from, to),
    enabled: signedIn,
  });

  const lastPathname = useRef(pathname);
  const { refetch } = query;
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (signedIn) void refetch();
  }, [pathname, signedIn, refetch]);

  const { data, isError } = query;
  return useMemo(() => {
    if (isError || !data) return null;
    return sidebarHours(windowDates, data.minutesByDay, data.hoursPerDay * 60);
  }, [isError, data, windowDates]);
}
