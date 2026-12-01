import { describe, expect, it, vi } from 'vitest';
import { dropSessionRenewal, withoutSessionRenewal } from './session-renewal';

const RENEWAL =
  'authjs.session-token=eyJ.renewed; Path=/; Expires=Tue, 01 Dec 2026 12:00:00 GMT; HttpOnly; SameSite=Lax';
const CSRF = 'authjs.csrf-token=abc%7Cdef; Path=/; HttpOnly; SameSite=Lax';

function answer(cookies: string[], body: unknown = { user: { id: 'u-1' } }) {
  const headers = new Headers({ 'content-type': 'application/json' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

describe('session read without renewal (#701)', () => {
  it('[ACC-E10] [ACC-13] the session read answers the session but does not write the session cookie again', async () => {
    const response = dropSessionRenewal(answer([RENEWAL, CSRF]));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: { id: 'u-1' } });
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.getSetCookie()).toEqual([CSRF]);
  });

  it('[ACC-E10] [ACC-13] drops every chunk of a renewal, and the deletion of a chunk that goes with it, behind https too', () => {
    const response = dropSessionRenewal(
      answer([
        '__Secure-authjs.session-token.0=eyJ.part0; Path=/; HttpOnly; Secure; SameSite=Lax',
        '__Secure-authjs.session-token.1=part1; Path=/; HttpOnly; Secure; SameSite=Lax',
        '__Secure-authjs.session-token=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
      ])
    );

    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('[ACC-10] lets the deletion of an expired or unreadable session through', () => {
    const deletion =
      'authjs.session-token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax';
    const original = answer([deletion], null);

    const response = dropSessionRenewal(original);

    expect(response).toBe(original);
    expect(response.headers.getSetCookie()).toEqual([deletion]);
  });

  it('[ACC-E10] only the session read of the Auth.js GET handler loses the renewal', async () => {
    const handler = vi.fn(async () => answer([RENEWAL]));
    const GET = withoutSessionRenewal(handler);

    const session = await GET(new Request('http://localhost:3000/api/auth/session'));
    const callback = await GET(
      new Request('http://localhost:3000/api/auth/callback/zitadel?code=x')
    );

    expect(session.headers.getSetCookie()).toEqual([]);
    expect(callback.headers.getSetCookie()).toEqual([RENEWAL]);
  });
});
