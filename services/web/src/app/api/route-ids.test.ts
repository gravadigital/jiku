import { NextRequest } from 'next/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { decodedToken } from '@/shared/utils/decoded-token';
import { GET as docsAttachment } from '../docs/attachments/[id]/route';
import { GET as downloadAttachment } from './attachments/[id]/download/route';
import { GET as previewAttachment, HEAD as headAttachment } from './attachments/[id]/preview/route';
import { GET as previewFile, HEAD as headFile } from './files/[id]/preview/route';
import { PATCH as patchRequirement } from './requirements/[reqid]/route';

vi.mock('@/shared/utils/decoded-token', () => ({ decodedToken: vi.fn() }));

type Handler = (req: NextRequest, ctx: { params: Promise<never> }) => Promise<Response>;

// Every server handler of the internal manager that puts an id it receives into the api URL.
const handlers: Array<{
  name: string;
  handler: Handler;
  param: string;
  method: string;
  prefix: string;
}> = [
  {
    name: 'PATCH /api/requirements/[reqid]',
    handler: patchRequirement as unknown as Handler,
    param: 'reqid',
    method: 'PATCH',
    prefix: '/api/requirements/',
  },
  {
    name: 'GET /api/attachments/[id]/download',
    handler: downloadAttachment as unknown as Handler,
    param: 'id',
    method: 'GET',
    prefix: '/api/attachments/',
  },
  {
    name: 'GET /api/attachments/[id]/preview',
    handler: previewAttachment as unknown as Handler,
    param: 'id',
    method: 'GET',
    prefix: '/api/attachments/',
  },
  {
    name: 'HEAD /api/attachments/[id]/preview',
    handler: headAttachment as unknown as Handler,
    param: 'id',
    method: 'HEAD',
    prefix: '/api/attachments/',
  },
  {
    name: 'GET /api/files/[id]/preview',
    handler: previewFile as unknown as Handler,
    param: 'id',
    method: 'GET',
    prefix: '/api/files/',
  },
  {
    name: 'HEAD /api/files/[id]/preview',
    handler: headFile as unknown as Handler,
    param: 'id',
    method: 'HEAD',
    prefix: '/api/files/',
  },
  {
    name: 'GET /docs/attachments/[id]',
    handler: docsAttachment as unknown as Handler,
    param: 'id',
    method: 'GET',
    prefix: '/api/docs/attachments/',
  },
];

function call(h: (typeof handlers)[number], value: string) {
  const req = new NextRequest('http://localhost/x', {
    method: h.method,
    ...(h.method === 'PATCH' ? { body: JSON.stringify({ title: 't' }) } : {}),
  });
  return h.handler(req, { params: Promise.resolve({ [h.param]: value }) as Promise<never> });
}

describe('server handlers of the manager: the id stays inside its api route', () => {
  const originalApiUrl = process.env.API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.API_URL = 'http://api:3000/';
    vi.mocked(decodedToken).mockResolvedValue({ accessToken: 'token-123' } as never);
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'not_found' }), { status: 404 }));
  });
  afterEach(() => {
    process.env.API_URL = originalApiUrl;
  });

  for (const h of handlers) {
    for (const dots of ['..', '.']) {
      it(`[634-AC-01] ${h.name}: an id "${dots}" never reaches the api with the token`, async () => {
        const response = await call(h, dots);

        expect(response.status).toBe(404);
        expect(global.fetch).not.toHaveBeenCalled();
      });
    }

    it(`[634-AC-01] ${h.name}: an id with "/", "?" or "#" is encoded inside its own segment`, async () => {
      await call(h, '../../persons?x=1#y');

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const target = new URL(String(vi.mocked(global.fetch).mock.calls[0][0]));
      expect(target.pathname.startsWith(h.prefix)).toBe(true);
      expect(target.pathname).toContain('..%2F..%2Fpersons%3Fx%3D1%23y');
      expect(target.search).toBe('');
    });
  }
});
