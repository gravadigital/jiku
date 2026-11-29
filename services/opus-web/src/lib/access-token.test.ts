// @vitest-environment node
import { encode } from 'next-auth/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/features/auth/config/nextauth.config';
import { getAccessToken } from './access-token';

const SECRET = 'unit-test-opus-secret';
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

vi.mock('@/features/auth/config/nextauth.config', () => ({ auth: vi.fn() }));

/** The portal's session cookie exactly as the code before #630 wrote it: the token inside, encrypted. */
async function sessionCookie(name: string, accessToken: string) {
  return encode({
    secret: SECRET,
    salt: name,
    token: {
      user: {
        id: 'ff4c1e2a-uuid',
        name: 'Elena Externa',
        email: 'external@jiku.test',
        roles: ['external-user'],
      },
      accessToken,
      refreshToken: undefined,
      expiresAt: Date.now() + 3600_000,
      identitySub: '300000000000000003',
      error: null,
    },
  });
}

describe('getAccessToken', () => {
  beforeEach(() => {
    vi.stubEnv('NEXTAUTH_SECRET', SECRET);
    cookieHeader = '';
    authorizationHeader = '';
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({
      user: {
        id: '300000000000000003',
        name: 'Elena Externa',
        email: 'external@jiku.test',
        roles: ['external-user'],
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
      expiresAt: Date.now() + 3600_000,
    });
  });

  it('[630-AC-01] reads the access token of a portal session cookie written before the change', async () => {
    cookieHeader = `${COOKIE}=${await sessionCookie(COOKIE, 'person-access-token')}`;

    expect(await getAccessToken()).toBe('person-access-token');
  });

  it('[ACC-17] reads it from the secure cookie the installations use behind https', async () => {
    cookieHeader = `${SECURE_COOKIE}=${await sessionCookie(SECURE_COOKIE, 'secure-token')}`;

    expect(await getAccessToken()).toBe('secure-token');
  });

  it('[ACC-17] gives nothing without a session', async () => {
    cookieHeader = `${COOKIE}=${await sessionCookie(COOKIE, 'person-access-token')}`;
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(null);

    expect(await getAccessToken()).toBeNull();
  });

  it('[ACC-17] gives nothing once the access token expired, as the portal session ends then (ACC-11)', async () => {
    cookieHeader = `${COOKIE}=${await sessionCookie(COOKIE, 'person-access-token')}`;
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({
      user: { id: '300000000000000003', roles: ['external-user'] },
      expires: new Date(Date.now() + 3600_000).toISOString(),
      expiresAt: Date.now() - 1000,
    });

    expect(await getAccessToken()).toBeNull();
  });

  it('[ACC-17] ignores an Authorization header the browser still sends, without a session cookie', async () => {
    // A tab with the bundle of before #630 still attaches the token itself; a session JWE in
    // the header must not be taken as the session either.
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
