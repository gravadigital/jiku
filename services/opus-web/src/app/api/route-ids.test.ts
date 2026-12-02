import { NextRequest } from 'next/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getAccessToken } from '@/lib/access-token';
import { GET as proxyGet, POST as proxyPost } from './opus/[...path]/route';
import { GET as previewAttachment } from './attachments/[id]/preview/route';
import { GET as previewFile, HEAD as headFile } from './files/[id]/preview/route';

vi.mock('@/lib/access-token', () => ({ getAccessToken: vi.fn() }));

type Handler = (req: NextRequest, ctx: { params: Promise<never> }) => Promise<Response>;

const single: Array<{ name: string; handler: Handler; method: string; prefix: string }> = [
  {
    name: 'GET /api/attachments/[id]/preview',
    handler: previewAttachment as unknown as Handler,
    method: 'GET',
    prefix: '/api/opus/attachments/',
  },
  {
    name: 'GET /api/files/[id]/preview',
    handler: previewFile as unknown as Handler,
    method: 'GET',
    prefix: '/api/files/',
  },
  {
    name: 'HEAD /api/files/[id]/preview',
    handler: headFile as unknown as Handler,
    method: 'HEAD',
    prefix: '/api/files/',
  },
];

const fetched = () => new URL(String(vi.mocked(global.fetch).mock.calls[0][0]));

describe('server handlers of the portal: the id stays inside its api route', () => {
  const originalApiUrl = process.env.API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.API_URL = 'http://api:3000';
    vi.mocked(getAccessToken).mockResolvedValue('token-123');
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'not_found' }), { status: 404 }));
  });
  afterEach(() => {
    process.env.API_URL = originalApiUrl;
  });

  for (const h of single) {
    const call = (id: string) =>
      h.handler(new NextRequest('http://localhost/x', { method: h.method }), {
        params: Promise.resolve({ id }) as Promise<never>,
      });

    for (const dots of ['..', '.']) {
      it(`[634-AC-01] ${h.name}: an id "${dots}" never reaches the api with the token`, async () => {
        const response = await call(dots);
        expect(response.status).toBe(404);
        expect(global.fetch).not.toHaveBeenCalled();
      });
    }

    it(`[634-AC-01] ${h.name}: an id with "/", "?" or "#" is encoded inside its own segment`, async () => {
      await call('../../persons?x=1#y');
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(fetched().pathname.startsWith(h.prefix)).toBe(true);
      expect(fetched().pathname).toContain('..%2F..%2Fpersons%3Fx%3D1%23y');
      expect(fetched().search).toBe('');
    });
  }

  const proxy = (method: 'GET' | 'POST', path: string[], search = '') =>
    (method === 'GET' ? proxyGet : proxyPost)(
      new NextRequest(`http://localhost/api/opus/x${search}`, {
        method,
        ...(method === 'POST' ? { body: '{}' } : {}),
      }),
      { params: Promise.resolve({ path }) }
    );

  for (const dots of ['..', '.']) {
    it(`[DEC-T09] the portal proxy refuses a "${dots}" segment: it never leaves /api/opus/*`, async () => {
      const response = await proxy('POST', ['requirements', dots, dots, 'requirements']);
      expect(response.status).toBe(404);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  }

  it('[DEC-T09] the portal proxy keeps a "/" inside its segment, under /api/opus/*', async () => {
    await proxy('GET', ['requirements', '../../requirements']);
    expect(fetched().pathname).toBe('/api/opus/requirements/..%2F..%2Frequirements');
  });

  it('[DEC-T09] the portal proxy still forwards a normal path with its query', async () => {
    await proxy('GET', ['projects', '7', 'users'], '?page=2');
    expect(fetched().pathname).toBe('/api/opus/projects/7/users');
    expect(fetched().search).toBe('?page=2');
  });
});
