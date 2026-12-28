// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/lib/auth';
import { apiClient } from '@/lib/axios';
import { GET } from './route';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/axios', () => ({ apiClient: { get: vi.fn() } }));

const ME = { id: 7, firstName: 'Uriel', lastName: 'Usuario', enabled: true, mustChargeWorkedTime: true, userId: 'sub-me' };
const OTHER = { id: 8, firstName: 'Ana', lastName: 'Admin', enabled: true, mustChargeWorkedTime: true, userId: 'sub-other' };

function call(from = '2026-10-13', to = '2026-10-23') {
  return GET(new NextRequest(`http://localhost:3000/api/sidebar-hours?from=${from}&to=${to}`));
}

function answer(persons: unknown[], overrides: Record<string, () => unknown> = {}) {
  vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
    for (const [prefix, respond] of Object.entries(overrides)) if (url.startsWith(prefix)) return respond() as never;
    if (url === '/persons') return { data: persons } as never;
    if (url === '/settings/hours-per-day') return { data: { hoursPerDay: 6 } } as never;
    if (url.startsWith('/worked-times?date=2026-10-19')) return { data: [{ date: '2026-10-19T00:00:00.000Z', minutes: 180 }] } as never;
    if (url.startsWith('/worked-times?date=2026-10-23')) return { data: [{ date: '2026-10-23T00:00:00.000Z', minutes: 60 }, { date: '2026-10-23T00:00:00.000Z', minutes: 30 }] } as never;
    if (url.startsWith('/worked-times')) return { data: [] } as never;
    if (url.startsWith('/unworked-times/report')) return { data: [{ date: '2026-10-23', totalMinutes: 120, entries: [] }] } as never;
    throw new Error(`unexpected ${url}`);
  });
}

describe('GET /api/sidebar-hours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { zitadelId: 'sub-me', roles: ['user'] } } as never);
  });

  it('[HOR-24] [HOR-26] reads the own Persona\'s worked times of each day, its absences and «horas por día»', async () => {
    answer([OTHER, ME]);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      hoursPerDay: 6,
      minutesByDay: { '2026-10-19': 180, '2026-10-23': 210 },
    });
    const urls = vi.mocked(apiClient.get).mock.calls.map(([url]) => url);
    expect(urls.filter((u) => u.startsWith('/worked-times?'))).toHaveLength(11);
    expect(urls).toContain('/worked-times?date=2026-10-13&personId=7');
    expect(urls).toContain('/unworked-times/report?dateFrom=2026-10-13&dateTo=2026-10-23&personId=7');
  });

  it('[DEC-39] an administrator reads his own Persona, never another', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { zitadelId: 'sub-other', roles: ['admin'] } } as never);
    answer([OTHER, ME]);
    await call();
    const urls = vi.mocked(apiClient.get).mock.calls.map(([url]) => url);
    expect(urls.filter((u) => u.includes('personId=')).every((u) => u.endsWith('personId=8'))).toBe(true);
  });

  it('[HOR-E23] without a linked Persona: null, and no hours are read', async () => {
    answer([OTHER]);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toBeNull();
    expect(vi.mocked(apiClient.get).mock.calls.map(([url]) => url)).toEqual(['/persons']);
  });

  it('[HOR-E23] a Persona that must not load hours: null', async () => {
    answer([{ ...ME, mustChargeWorkedTime: false }]);
    expect(await (await call()).json()).toBeNull();
  });

  it.each([
    ['/persons'],
    ['/settings/hours-per-day'],
    ['/worked-times'],
    ['/unworked-times/report'],
  ])('[HOR-E24] a failed read of %s answers 502', async (prefix) => {
    answer([ME], { [prefix]: () => Promise.reject({ status: 503, code: 'service_unavailable' }) });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await call();
    expect(response.status).toBe(502);
    error.mockRestore();
  });

  it('without a session: 401, nothing read', async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it.each([
    ['2026-10-12', '2026-10-23'],
    ['2026-10-23', '2026-10-13'],
    ['13/10/2026', '2026-10-23'],
    ['2026-10-13', ''],
  ])('a range that is not at most 11 ISO days (%s..%s): 400, nothing read', async (from, to) => {
    expect((await call(from, to)).status).toBe(400);
    expect(apiClient.get).not.toHaveBeenCalled();
  });
});
