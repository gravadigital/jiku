import { NextRequest, NextResponse } from 'next/server';
import { encodePart } from '@/lib/api-path';
import { auth } from '@/lib/auth';
import { apiClient } from '@/lib/axios';
import { addDays } from '@/shared/utils/team-time-zone';
import type { Person } from '@/features/auth/types/auth.types';
import type { SidebarHoursResponse } from '@/features/worked-times/types/sidebar-hours.types';
import type { UnworkedTimeReportDay } from '@/features/worked-times/types/unworked-time.types';
import type { WorkedTimeEntry } from '@/features/worked-times/types/worked-time.types';

/** The most days one call reads: the selector of «Carga de horas», today and the 10 before (HOR-08). */
const MAX_DAYS = 11;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/**
 * How long each read of the api may take (HOR-E24: a read that does not answer is a failed read).
 * The client of `src/lib/axios.ts` has no timeout of its own: without this, a silent api would keep
 * the request, and the browser's, open for as long as the connection lasts.
 */
export const READ_TIMEOUT_MS = 10_000;
const READ = { timeout: READ_TIMEOUT_MS };

function daysBetween(from: string, to: string): string[] | null {
  if (!ISO_DAY.test(from) || !ISO_DAY.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    return null;
  }
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
    if (days.length > MAX_DAYS) return null;
  }
  return days.length > 0 ? days : null;
}

/**
 * GET /api/sidebar-hours?from&to — the own hours of the sidebar (requirement 788): the Persona
 * of whoever uses the gestor (DEC-39), its worked times of each day (HOR-07), its absences of the
 * range (AUS-08) and «horas por día» (HOR-19), the reads «Carga de horas» uses.
 *
 * A route handler, not a Server Action: the sidebar reads on every screen opened (HOR-27), and the
 * browser dispatches Server Actions one at a time through the router, so these reads would queue
 * with each screen's own and with its navigations. Next documents Server Functions for mutations.
 *
 * 200 `null` without a linked, enabled Persona that must load hours (HOR-E23); 401 without a
 * session; 400 with a range that is not one of at most 11 ISO days; 502 when a read of the api
 * fails or does not answer within `READ_TIMEOUT_MS` (HOR-E24: the sidebar shows nothing and tries
 * again on the next screen).
 */
export const GET = async (request: NextRequest) => {
  const session = await auth();
  const zitadelId = session?.user?.zitadelId;
  if (!session || !zitadelId) {
    return NextResponse.json({ code: 'unauthorized', message: 'Unauthorized' }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const days = daysBetween(params.get('from') ?? '', params.get('to') ?? '');
  if (!days) {
    return NextResponse.json({ code: 'invalid_fields', message: 'Invalid field - from/to' }, { status: 400 });
  }

  try {
    const persons = (await apiClient.get<Person[]>('/persons', READ)).data;
    const person = persons.find((p) => p.userId === zitadelId);
    if (!person?.id || person.mustChargeWorkedTime !== true) {
      return NextResponse.json(null satisfies SidebarHoursResponse);
    }
    const personId = encodePart(person.id);
    const [hoursPerDay, worked, unworked] = await Promise.all([
      apiClient.get<{ hoursPerDay: number }>('/settings/hours-per-day', READ),
      Promise.all(
        days.map((day) =>
          apiClient.get<WorkedTimeEntry[]>(`/worked-times?date=${encodePart(day)}&personId=${personId}`, READ)
        )
      ),
      apiClient.get<UnworkedTimeReportDay[]>(
        `/unworked-times/report?dateFrom=${encodePart(days[0])}&dateTo=${encodePart(days[days.length - 1])}&personId=${personId}`,
        READ
      ),
    ]);

    const minutesByDay: Record<string, number> = {};
    for (const entry of worked.flatMap((response) => response.data)) {
      const day = entry.date.slice(0, 10);
      minutesByDay[day] = (minutesByDay[day] ?? 0) + entry.minutes;
    }
    for (const day of unworked.data) {
      minutesByDay[day.date] = (minutesByDay[day.date] ?? 0) + day.totalMinutes;
    }
    const body: SidebarHoursResponse = { hoursPerDay: hoursPerDay.data.hoursPerDay, minutesByDay };
    return NextResponse.json(body);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    console.error('GET /api/sidebar-hours: a read of the api failed', { status });
    return NextResponse.json({ code: 'bad_gateway', message: 'Bad gateway' }, { status: 502 });
  }
};
