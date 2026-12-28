// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/lib/auth';
import { apiClient } from '@/lib/axios';
import { GET as searchDocuments } from './documents/route';
import { GET as search } from './route';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/axios', () => ({ apiClient: { get: vi.fn() } }));

const call = (handler: typeof search, q: string | null) =>
  handler(new NextRequest(`http://localhost:3000/api/search${q === null ? '' : `?q=${encodeURIComponent(q)}`}`));

const RECORDS = {
  projects: { items: [], hasMore: false },
  requirements: { items: [{ id: 1, title: 'Diseño', state: 'analisis', project: null }], hasMore: false },
  tasks: { items: [], hasMore: false },
  clients: { items: [], hasMore: false },
};

const hit = (n: number, refs = {}) => ({
  documentId: `DOC${n}`,
  version: 1,
  title: `Documento ${n}`,
  path: '/',
  headingPath: [],
  snippet: '',
  score: 1,
  updatedAt: '2026-12-01T00:00:00Z',
  updatedBy: 'sub',
  ...refs,
});

describe('route handlers of the global search (requirement 787)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { zitadelId: 'sub', roles: ['user'] } } as never);
  });

  for (const [name, handler] of [['GET /api/search', search], ['GET /api/search/documents', searchDocuments]] as const) {
    describe(name, () => {
      it('[BSQ-E2] with less than 2 characters (spaces around do not count) answers 400 and asks the api nothing', async () => {
        for (const q of [null, '', 'a', '  a  ', 'a'.repeat(201)]) {
          expect((await call(handler, q)).status).toBe(400);
        }
        expect(apiClient.get).not.toHaveBeenCalled();
      });

      it('answers 401 without a session', async () => {
        vi.mocked(auth).mockResolvedValue(null as never);
        expect((await call(handler, 'diseño')).status).toBe(401);
        expect(apiClient.get).not.toHaveBeenCalled();
      });

      it('[BSQ-E3] [BSQ-E4] answers 502 when the api fails or does not answer in time', async () => {
        vi.mocked(apiClient.get).mockRejectedValue({ status: 503, code: 'module_unavailable', message: 'x' });
        const response = await call(handler, 'diseño');
        expect(response.status).toBe(502);
        expect(await response.json()).toMatchObject({ code: 'module_unavailable' });
      });
    });
  }

  it('[BSQ-10] GET /api/search asks the api its global search with the trimmed text, with a timeout', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: RECORDS } as never);
    const response = await call(search, '  diseño  ');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(RECORDS);
    expect(apiClient.get).toHaveBeenCalledWith('/search', { params: { q: 'diseño' }, timeout: 10_000 });
  });

  it('[BSQ-07] [BSQ-08] GET /api/search/documents asks the docs search for 6, keeps 5 in its order with their related names', async () => {
    const hits = [
      hit(1, {
        projectRefs: [{ id: 3, name: 'Portal', code: 'P', clientId: 1 }, { id: 9, name: null, code: null, clientId: null }],
        clientRefs: [{ id: 1, name: 'Acme' }],
      }),
      ...[2, 3, 4, 5, 6].map((n) => hit(n)),
    ];
    vi.mocked(apiClient.get).mockResolvedValue({ data: { items: hits } } as never);
    const response = await call(searchDocuments, 'manual');
    expect(apiClient.get).toHaveBeenCalledWith('/docs/search', { params: { q: 'manual', limit: 6 }, timeout: 10_000 });
    const body = await response.json();
    expect(body.hasMore).toBe(true);
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(['DOC1', 'DOC2', 'DOC3', 'DOC4', 'DOC5']);
    expect(body.items[0]).toEqual({ id: 'DOC1', title: 'Documento 1', related: ['Portal', '#9', 'Acme'] });
  });

  it('[BSQ-08] GET /api/search/documents without a sixth result has no more', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { items: [hit(1)] } } as never);
    expect(await (await call(searchDocuments, 'manual')).json()).toEqual({
      items: [{ id: 'DOC1', title: 'Documento 1', related: [] }],
      hasMore: false,
    });
  });
});
