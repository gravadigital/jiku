import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPersons } from '@/features/auth/services/personsApi';
import { getHoursPerDay } from '@/features/time-allocation/services/timeAllocationApi';
import { getUnworkedTimesReport } from '../services/unworkedTimesApi';
import { getWorkedTimesMultipleDates } from '../services/workedTimesApi';
import { useSidebarHours } from './useSidebarHours';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/projects') }));
vi.mock('next-auth/react', () => ({ useSession: vi.fn() }));
vi.mock('@/features/auth/services/personsApi', () => ({ getPersons: vi.fn() }));
vi.mock('@/features/time-allocation/services/timeAllocationApi', () => ({ getHoursPerDay: vi.fn() }));
vi.mock('../services/unworkedTimesApi', () => ({ getUnworkedTimesReport: vi.fn() }));
vi.mock('../services/workedTimesApi', () => ({ getWorkedTimesMultipleDates: vi.fn() }));

const TZ = 'America/Argentina/Buenos_Aires';
// Friday 2026-10-23 at noon in Buenos Aires.
const FRIDAY = new Date('2026-10-23T15:00:00Z');
const ME = { id: 7, firstName: 'Uriel', lastName: 'Usuario', enabled: true, mustChargeWorkedTime: true, userId: 'sub-me' };
const OTHER = { id: 8, firstName: 'Ana', lastName: 'Admin', enabled: true, mustChargeWorkedTime: true, userId: 'sub-other' };

const worked = (date: string, minutes: number, personId = 7) => ({ id: Math.random(), date, minutes, personId });

function setSession(zitadelId: string | undefined, roles: string[] = ['user']) {
  vi.mocked(useSession).mockReturnValue({
    data: zitadelId ? { user: { zitadelId, roles }, expires: '' } : null,
    status: zitadelId ? 'authenticated' : 'unauthenticated',
    update: vi.fn(),
  } as never);
}

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return { Wrapper, queryClient };
}

describe('useSidebarHours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FRIDAY);
    vi.mocked(usePathname).mockReturnValue('/projects');
    setSession('sub-me');
    vi.mocked(getPersons).mockResolvedValue([OTHER, ME] as never);
    vi.mocked(getHoursPerDay).mockResolvedValue({ hoursPerDay: 6 } as never);
    vi.mocked(getUnworkedTimesReport).mockResolvedValue([]);
    vi.mocked(getWorkedTimesMultipleDates).mockImplementation(async (dates) =>
      dates
        .filter((d) => !['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'].includes(d))
        .map((d) => worked(d, 360))
        .concat([worked('2026-10-19', 180), worked('2026-10-21', 450), worked('2026-10-22', 240)]) as never
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('[HOR-24] [HOR-26] reads the own Persona\'s window in the team time zone: three short days, today apart', async () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.missingDays).toEqual(['2026-10-19', '2026-10-20', '2026-10-22']);
    expect(result.current?.today).toMatchObject({ minutes: 0, minimumMinutes: 360, state: 'short' });
    const [dates, personId] = vi.mocked(getWorkedTimesMultipleDates).mock.calls[0];
    expect(dates[0]).toBe('2026-10-13');
    expect(dates[10]).toBe('2026-10-23');
    expect(personId).toBe(7);
    expect(getUnworkedTimesReport).toHaveBeenCalledWith('2026-10-13', '2026-10-23', 7);
  });

  it('[HOR-24] [DEC-39] an administrator sees his own Persona, never another', async () => {
    setSession('sub-other', ['admin']);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(vi.mocked(getWorkedTimesMultipleDates).mock.calls[0][1]).toBe(8);
  });

  it('[HOR-26] absences count with the worked minutes of today', async () => {
    vi.mocked(getUnworkedTimesReport).mockResolvedValue([
      { date: '2026-10-23', totalMinutes: 270, entries: [] },
    ] as never);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.today.minutes).toBe(270);
  });

  it('[HOR-E23] without a linked Persona: nothing, and no hours are read', async () => {
    setSession('sub-nobody');
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(getPersons).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toBeNull();
    expect(getWorkedTimesMultipleDates).not.toHaveBeenCalled();
  });

  it('[HOR-E23] a Persona that must not load hours: nothing', async () => {
    vi.mocked(getPersons).mockResolvedValue([{ ...ME, mustChargeWorkedTime: false }] as never);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(getPersons).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toBeNull();
    expect(getWorkedTimesMultipleDates).not.toHaveBeenCalled();
  });

  it.each([
    ['hours', () => vi.mocked(getWorkedTimesMultipleDates).mockRejectedValue(new Error('down'))],
    ['absences', () => vi.mocked(getUnworkedTimesReport).mockRejectedValue(new Error('down'))],
    ['«horas por día»', () => vi.mocked(getHoursPerDay).mockRejectedValue(new Error('down'))],
    ['persons', () => vi.mocked(getPersons).mockRejectedValue(new Error('down'))],
  ])('[HOR-E24] a failed read of %s: nothing, and it tries again on opening another screen', async (_, fail) => {
    fail();
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(getPersons).toHaveBeenCalled());
    await act(async () => {});
    await act(async () => {});
    expect(result.current).toBeNull();

    // The next screen: everything answers again.
    vi.mocked(getPersons).mockResolvedValue([ME] as never);
    vi.mocked(getHoursPerDay).mockResolvedValue({ hoursPerDay: 6 } as never);
    vi.mocked(getUnworkedTimesReport).mockResolvedValue([]);
    vi.mocked(getWorkedTimesMultipleDates).mockResolvedValue([]);
    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(result.current).not.toBeNull());
  });

  it('[HOR-27] reads again on opening each screen', async () => {
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const calls = vi.mocked(getWorkedTimesMultipleDates).mock.calls.length;
    vi.mocked(getWorkedTimesMultipleDates).mockResolvedValue([worked('2026-10-23', 360)] as never);
    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(vi.mocked(getWorkedTimesMultipleDates).mock.calls.length).toBeGreaterThan(calls));
    await waitFor(() => expect(result.current?.today.state).toBe('complete'));
  });

  it('[HOR-27] a load, edit or delete of hours or absences (their invalidation) recalculates without reloading', async () => {
    const { Wrapper, queryClient } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());

    vi.mocked(getUnworkedTimesReport).mockResolvedValue([
      { date: '2026-10-19', totalMinutes: 180, entries: [] },
    ] as never);
    await act(() => queryClient.invalidateQueries({ queryKey: ['unworked-times-report'] }));
    await waitFor(() => expect(result.current?.missingDays).toEqual(['2026-10-20', '2026-10-22']));

    vi.mocked(getWorkedTimesMultipleDates).mockResolvedValue([] as never);
    await act(() => queryClient.invalidateQueries({ queryKey: ['worked-times'] }));
    await waitFor(() => expect(result.current?.today.minutes).toBe(0));
    expect(result.current?.missingDays).toHaveLength(8);
  });
});
