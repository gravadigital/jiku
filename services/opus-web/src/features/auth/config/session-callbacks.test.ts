import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { describe, expect, it } from 'vitest';
import { sessionCallback } from './session-callbacks';

/** The content of a portal session cookie as the code before #630 wrote it (and still writes it). */
const cookieToken = {
  user: {
    id: 'ff4c1e2a-uuid',
    name: 'Elena Externa',
    email: 'external@jiku.test',
    roles: ['external-user'],
  },
  accessToken: 'eyJhbGciOiJSUzI1NiJ9.person.token',
  refreshToken: 'refresh-token',
  expiresAt: 1764460800000,
  identitySub: '300000000000000003',
  error: null,
} as unknown as JWT;

function baseSession(): Session {
  return {
    user: { name: 'Elena Externa', email: 'external@jiku.test', image: null } as never,
    expires: '2026-11-29T23:00:00.000Z',
  } as Session;
}

describe('sessionCallback', () => {
  it('[ACC-17] [630-AC-01] the session for the browser has no access token, even from a cookie of before the change', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    const serialized = JSON.stringify(session);
    expect(serialized).not.toContain('person.token');
    expect(serialized).not.toContain('refresh-token');
    expect(Object.keys(session).sort()).toEqual(['expires', 'expiresAt', 'user']);
  });

  it('[ACC-17] the session for the browser carries only id (the sub), roles, name, email and the expiry', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    expect(session.user).toEqual({
      id: '300000000000000003',
      name: 'Elena Externa',
      email: 'external@jiku.test',
      roles: ['external-user'],
    });
    expect(session.expires).toBe('2026-11-29T23:00:00.000Z');
    expect((session as { expiresAt?: number }).expiresAt).toBe(1764460800000);
  });
});
