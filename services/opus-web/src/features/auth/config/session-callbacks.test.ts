import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { describe, expect, it } from 'vitest';
import { jwtCallback, sessionCallback } from './session-callbacks';

/** The content of a portal session cookie as the code before #630 wrote it (and still writes it). */
const cookieToken = {
  user: {
    id: 'ff4c1e2a-uuid',
    name: 'Elena Externa',
    email: 'external@jiku.test',
    roles: ['external-user'],
  },
  accessToken: 'eyJhbGciOiJSUzI1NiJ9.person.token',
  idToken: 'eyJhbGciOiJSUzI1NiJ9.identity.token',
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

describe('jwtCallback', () => {
  it('[ACC-17] keeps the identity token in the encrypted cookie at sign-in, next to the access token', async () => {
    const token = await jwtCallback({
      token: {} as JWT,
      user: { id: 'ff4c1e2a-uuid', roles: ['external-user'] } as never,
      account: {
        access_token: 'eyJhbGciOiJSUzI1NiJ9.person.token',
        id_token: 'eyJhbGciOiJSUzI1NiJ9.identity.token',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        providerAccountId: '300000000000000003',
      } as never,
    });

    expect(token.idToken).toBe('eyJhbGciOiJSUzI1NiJ9.identity.token');
  });

  it('[ACC-E9] a session opened before #638 keeps working without an identity token', async () => {
    const before: Record<string, unknown> = { ...cookieToken };
    delete before.idToken;

    const token = await jwtCallback({ token: { ...before } as JWT });

    expect(token.accessToken).toBe(cookieToken.accessToken);
    expect(token.idToken).toBeUndefined();
  });
});

describe('sessionCallback and the identity token', () => {
  it('[ACC-17] the session for the browser never carries the identity token', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    expect(JSON.stringify(session)).not.toContain(cookieToken.idToken as string);
  });
});
