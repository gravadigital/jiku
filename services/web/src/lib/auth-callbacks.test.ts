import { describe, expect, it } from 'vitest';
import { jwtCallback, sessionCallback } from './auth-callbacks';
import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';

/** The content of a session cookie as the code before #630 wrote it (and still writes it). */
const cookieToken = {
  user: { id: 'ff4c1e2a-uuid', roles: ['admin', 'user'] },
  accessToken: 'eyJhbGciOiJSUzI1NiJ9.person.token',
  idToken: 'eyJhbGciOiJSUzI1NiJ9.identity.token',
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

describe('sessionCallback — name (ACC-12)', () => {
  it('[ACC-12] takes the name of the signed-in person from the cookie when the session lacks it', async () => {
    const token = { ...cookieToken, user: { id: 'u1', roles: ['user'], name: 'Uriel Usuario' } } as JWT;
    const session = await sessionCallback({
      session: { user: {} as never, expires: '2026-11-29T23:00:00.000Z' } as Session,
      token,
    });

    expect(session.user?.name).toBe('Uriel Usuario');
  });

  it('[ACC-12] without a name anywhere the session carries none', async () => {
    const token = { ...cookieToken, user: { id: 'u1', roles: ['user'] } } as JWT;
    const session = await sessionCallback({
      session: { user: {} as never, expires: '2026-11-29T23:00:00.000Z' } as Session,
      token,
    });

    expect(session.user).not.toHaveProperty('name');
  });
});

describe('jwtCallback', () => {
  it('[ACC-17] keeps the identity token in the encrypted cookie at sign-in, next to the access token', async () => {
    const token = await jwtCallback({
      token: {} as JWT,
      user: { id: 'ff4c1e2a-uuid', roles: ['admin'] } as never,
      account: {
        access_token: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIzMDAifQ.sig',
        id_token: 'eyJhbGciOiJSUzI1NiJ9.identity.token',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      } as never,
    });

    expect(token?.idToken).toBe('eyJhbGciOiJSUzI1NiJ9.identity.token');
  });

  it('[ACC-E9] a session opened before #638 keeps working without an identity token', async () => {
    const before: Record<string, unknown> = { ...(cookieToken) };
    delete before.idToken;

    const token = await jwtCallback({ token: { ...before } as JWT });

    expect(token?.accessToken).toBe(cookieToken.accessToken);
    expect(token?.idToken).toBeUndefined();
  });
});

describe('sessionCallback and the identity token', () => {
  it('[ACC-17] the session for the browser never carries the identity token', async () => {
    const session = await sessionCallback({ session: baseSession(), token: cookieToken });

    expect(JSON.stringify(session)).not.toContain(cookieToken.idToken as string);
  });
});
