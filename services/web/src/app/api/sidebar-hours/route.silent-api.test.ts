// @vitest-environment node
import http from 'node:http';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: { zitadelId: 'sub-me', roles: ['user'] } })) }));
vi.mock('@/lib/access-token', () => ({ getAccessToken: vi.fn(async () => 'person-access-token') }));

/**
 * HOR-E24, the read that does not answer: a real api client against an api that accepts the
 * connection and never answers. The route gives up after `READ_TIMEOUT_MS` with a 502.
 */
describe('GET /api/sidebar-hours against an api that does not answer', () => {
  const held: http.ServerResponse[] = [];
  const server = http.createServer((_req, res) => {
    held.push(res);
  });

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    process.env.API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  afterAll(async () => {
    for (const res of held) res.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('[HOR-E24] a read that does not answer is given up after the timeout: 502', async () => {
    vi.resetModules();
    const { GET, READ_TIMEOUT_MS } = await import('./route');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const started = Date.now();
    const response = await GET(
      new NextRequest('http://localhost:3000/api/sidebar-hours?from=2026-10-13&to=2026-10-23')
    );
    const elapsed = Date.now() - started;
    expect(response.status).toBe(502);
    expect(held.length).toBeGreaterThan(0);
    expect(elapsed).toBeGreaterThanOrEqual(READ_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(READ_TIMEOUT_MS + 3_000);
    error.mockRestore();
  }, 20_000);
});
