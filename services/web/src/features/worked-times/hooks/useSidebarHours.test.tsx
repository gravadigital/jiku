import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSidebarHours } from '../services/sidebarHoursApi';
import { useCreateUnworkedTime } from './useCreateUnworkedTime';
import { useCreateWorkedTime } from './useCreateWorkedTime';
import { useDeleteUnworkedTime } from './useDeleteUnworkedTime';
import { useDeleteWorkedTime } from './useDeleteWorkedTime';
import { useSidebarHours } from './useSidebarHours';
import { useUpdateUnworkedTime } from './useUpdateUnworkedTime';
import { useUpdateWorkedTime } from './useUpdateWorkedTime';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/projects') }));
vi.mock('next-auth/react', () => ({ useSession: vi.fn() }));
vi.mock('../services/sidebarHoursApi', () => ({ getSidebarHours: vi.fn() }));
vi.mock('../services/unworkedTimesApi', () => ({
  createUnworkedTime: vi.fn(async () => ({})),
  deleteUnworkedTime: vi.fn(async () => undefined),
  updateUnworkedTime: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock('../services/workedTimesApi', () => ({
  createWorkedTime: vi.fn(async () => ({})),
  deleteWorkedTime: vi.fn(async () => undefined),
  updateWorkedTime: vi.fn(async () => ({ ok: true, data: {} })),
}));

const TZ = 'America/Argentina/Buenos_Aires';
// Friday 2026-10-23 at noon in Buenos Aires.
const FRIDAY = new Date('2026-10-23T15:00:00Z');
const FULL: Record<string, number> = {
  '2026-10-13': 360,
  '2026-10-14': 360,
  '2026-10-15': 360,
  '2026-10-16': 360,
};
const EXAMPLE = { ...FULL, '2026-10-19': 180, '2026-10-21': 450, '2026-10-22': 240 };

function setSession(zitadelId: string | undefined) {
  vi.mocked(useSession).mockReturnValue({
    data: zitadelId ? { user: { zitadelId, roles: ['user'] }, expires: '' } : null,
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
    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 6, minutesByDay: EXAMPLE });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('[HOR-24] [HOR-26] reads the window of the selector in the team time zone: three short days, today apart', async () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(getSidebarHours).toHaveBeenCalledWith('2026-10-13', '2026-10-23', expect.any(AbortSignal));
    expect(result.current?.missingDays).toEqual(['2026-10-19', '2026-10-20', '2026-10-22']);
    expect(result.current?.today).toMatchObject({ minutes: 0, minimumMinutes: 360, state: 'short' });
  });

  it('[HOR-24] uses «horas por día» as the minimum (DEC-35)', async () => {
    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 8, minutesByDay: EXAMPLE });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.missingDays).toHaveLength(8);
    expect(result.current?.today.minimumMinutes).toBe(480);
  });

  it('[HOR-E23] the route answers null (no Persona that loads hours): nothing', async () => {
    vi.mocked(getSidebarHours).mockResolvedValue(null);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(getSidebarHours).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toBeNull();
  });

  it('[HOR-E23] without a session: nothing, and nothing is read', async () => {
    setSession(undefined);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await act(async () => {});
    expect(result.current).toBeNull();
    expect(getSidebarHours).not.toHaveBeenCalled();
  });

  it('[HOR-E24] a failed read: nothing, and it tries again on opening another screen', async () => {
    vi.mocked(getSidebarHours).mockRejectedValue(new Error('502'));
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(getSidebarHours).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toBeNull();

    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 6, minutesByDay: EXAMPLE });
    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(result.current).not.toBeNull());
  });

  it('[HOR-E24] a read that does not answer: nothing, the next screen aborts it and reads again', async () => {
    const signals: AbortSignal[] = [];
    vi.mocked(getSidebarHours).mockImplementation(
      (_from, _to, signal) =>
        new Promise((_, reject) => {
          signals.push(signal!);
          signal?.addEventListener('abort', () => reject(signal.reason));
        })
    );
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(result.current).toBeNull();

    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[0].aborted).toBe(true);
    expect(result.current).toBeNull();

    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 6, minutesByDay: EXAMPLE });
    vi.mocked(usePathname).mockReturnValue('/objectives');
    rerender();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(signals[1].aborted).toBe(true);
  });

  it('[HOR-E24] a read that fails after a good one hides what was shown', async () => {
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    vi.mocked(getSidebarHours).mockRejectedValue(new Error('502'));
    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('[HOR-27] reads again on opening each screen', async () => {
    const { Wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useSidebarHours(TZ), { wrapper: Wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 6, minutesByDay: { ...EXAMPLE, '2026-10-23': 360 } });
    vi.mocked(usePathname).mockReturnValue('/requirements');
    rerender();
    await waitFor(() => expect(result.current?.today.state).toBe('complete'));
    expect(getSidebarHours).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an absence loaded', () => useCreateUnworkedTime(), (m: any) => m.mutateAsync({ date: '2026-10-20', minutes: 60, reason: 'medico' })],
    ['an absence edited', () => useUpdateUnworkedTime(), (m: any) => m.mutateAsync({ id: 1, payload: { reason: 'medico', minutes: 60, note: null } })],
    ['an absence deleted', () => useDeleteUnworkedTime(), (m: any) => m.mutateAsync(1)],
    ['worked hours loaded', () => useCreateWorkedTime(), (m: any) => m.mutateAsync({ date: '2026-10-20', minutes: 60, projectId: 1 })],
    ['worked hours edited', () => useUpdateWorkedTime(), (m: any) => m.mutateAsync({ id: 1, payload: { projectId: 1, minutes: 60, note: null } })],
    ['worked hours deleted', () => useDeleteWorkedTime(), (m: any) => m.mutateAsync(1)],
  ])('[HOR-27] %s recalculates it without reloading', async (_, useMutationHook, run) => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => ({ hours: useSidebarHours(TZ), mutation: useMutationHook() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.hours).not.toBeNull());
    vi.mocked(getSidebarHours).mockResolvedValue({ hoursPerDay: 6, minutesByDay: { ...EXAMPLE, '2026-10-20': 360 } });
    await act(() => run(result.current.mutation));
    await waitFor(() => expect(result.current.hours?.missingDays).toEqual(['2026-10-19', '2026-10-22']));
  });
});
