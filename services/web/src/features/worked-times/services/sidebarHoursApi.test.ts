import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIDEBAR_HOURS_TIMEOUT_MS, getSidebarHours } from './sidebarHoursApi';

/** A fetch that never answers, and rejects when its signal aborts, as the browser's does. */
function silentFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
  );
}

describe('getSidebarHours', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('[HOR-24] asks the gestor for the range', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ hoursPerDay: 6, minutesByDay: {} })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getSidebarHours('2026-10-13', '2026-10-23')).resolves.toEqual({ hoursPerDay: 6, minutesByDay: {} });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/sidebar-hours?from=2026-10-13&to=2026-10-23');
  });

  it('[HOR-E24] a read that fails throws', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    await expect(getSidebarHours('2026-10-13', '2026-10-23')).rejects.toThrow('502');
  });

  it('[HOR-E24] a read that does not answer is given up after the timeout', async () => {
    vi.stubGlobal('fetch', silentFetch());
    const read = getSidebarHours('2026-10-13', '2026-10-23');
    const settled = vi.fn();
    read.catch(settled);
    await vi.advanceTimersByTimeAsync(SIDEBAR_HOURS_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalled();
  });

  it('[HOR-E24] the next screen\'s read aborts one that has not answered', async () => {
    vi.stubGlobal('fetch', silentFetch());
    const controller = new AbortController();
    const read = getSidebarHours('2026-10-13', '2026-10-23', controller.signal);
    controller.abort();
    await expect(read).rejects.toBeDefined();
  });
});
