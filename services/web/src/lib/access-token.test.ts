// @vitest-environment node
import { encode } from 'next-auth/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from './access-token';
import { auth } from './auth';

const SECRET = 'unit-test-web-secret';
const COOKIE = 'authjs.session-token';
const SECURE_COOKIE = '__Secure-authjs.session-token';

let cookieHeader = '';
let authorizationHeader = '';

vi.mock('next/headers', () => ({
  headers: async () => {
    const h = new Headers();
    if (cookieHeader) h.set('cookie', cookieHeader);
    if (authorizationHeader) h.set('authorization', authorizationHeader);
    return h;
  },
}));

vi.mock('./auth', () => ({ auth: vi.fn() }));

/** The session cookie exactly as the code before #630 wrote it: the token inside, encrypted. */
async function sessionCookie(name: string, accessToken: string) {
  return encode({
    secret: SECRET,
    salt: name,
    token: {
      user: { id: 'ff4c1e2a-uuid', roles: ['admin'] },
      accessToken,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      zitadelSub: '300000000000000001',
    },
  });
}

describe('getAccessToken', () => {
  beforeEach(() => {
    vi.stubEnv('AUTH_SECRET', SECRET);
    cookieHeader = '';
    authorizationHeader = '';
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'ff4c1e2a-uuid', roles: ['admin'] },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    } as never);
  });

  it('[630-AC-01] reads the access token of a session cookie written before the change', async () => {
    cookieHeader = `${COOKIE}=${await sessionCookie(COOKIE, 'person-access-token')}`;

    expect(await getAccessToken()).toBe('person-access-token');
  });

  it('[ACC-17] reads it from the secure cookie the installations use behind https', async () => {
    cookieHeader = `${SECURE_COOKIE}=${await sessionCookie(SECURE_COOKIE, 'secure-token')}`;

    expect(await getAccessToken()).toBe('secure-token');
  });

  it('[ACC-17] gives nothing when the session is over, even if the cookie is still there', async () => {
    cookieHeader = `${COOKIE}=${await sessionCookie(COOKIE, 'person-access-token')}`;
    vi.mocked(auth).mockResolvedValue(null as never);

    expect(await getAccessToken()).toBeNull();
  });

  it('[ACC-17] gives nothing without a session cookie, whatever Authorization header comes', async () => {
    authorizationHeader = `Bearer ${await encode({ secret: SECRET, salt: COOKIE, token: { accessToken: 'from-header' } })}`;

    expect(await getAccessToken()).toBeNull();
  });

  it('[ACC-17] gives nothing for a cookie encrypted with another secret', async () => {
    const forged = await encode({
      secret: 'another-secret',
      salt: COOKIE,
      token: { accessToken: 'forged' },
    });
    cookieHeader = `${COOKIE}=${forged}`;

    expect(await getAccessToken()).toBeNull();
  });
});
