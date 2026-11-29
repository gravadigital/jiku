import { describe, expect, it } from 'vitest';
import { sessionCallback } from './auth-callbacks';
import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';

/** The content of a session cookie as the code before #630 wrote it (and still writes it). */
const cookieToken = {
  user: { id: 'ff4c1e2a-uuid', roles: ['admin', 'user'] },
  accessToken: 'eyJhbGciOiJSUzI1NiJ9.person.token',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
  zitadelSub: '300000000000000001',
  name: 'Ana Admin',
  email: 'admin@jiku.test',
} as JWT;

function baseSession(): Session {
  return {
    user: { name: 'Ana Admin', email: 'admin@jiku.test', image: null } as never,
    expires: '2026-11-29T23:00:00.000Z',
  } as Session;
}

describe('sessionCallback', () => {
  it('[ACC-17] [630-AC-01] the session for the browser has no access token, even from a cookie of before the change', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    expect(JSON.stringify(session)).not.toContain(cookieToken.accessToken as string);
    expect(Object.keys(session).sort()).toEqual(['expires', 'user']);
  });

  it('[ACC-17] the session for the browser carries only id, sub, roles, name, email and the expiry', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    expect(session.user).toEqual({
      id: 'ff4c1e2a-uuid',
      zitadelId: '300000000000000001',
      roles: ['admin', 'user'],
      name: 'Ana Admin',
      email: 'admin@jiku.test',
    });
    expect(session.expires).toBe('2026-11-29T23:00:00.000Z');
  });
});
