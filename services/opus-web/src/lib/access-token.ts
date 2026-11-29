import { getToken } from 'next-auth/jwt';
import type { Session } from 'next-auth';
import { headers } from 'next/headers';
import { auth } from '@/features/auth/config/nextauth.config';

// The two names Auth.js gives the session cookie: `__Secure-` behind https (the installations),
// the plain one over http (the local stack).
const COOKIE_VARIANTS = [true, false];

/**
 * The person's access token, for the server to call the api. It is read from the encrypted
 * session cookie, never from the session the browser gets, which does not carry it (ACC-17,
 * DEC-T36). Server only: the `/api/opus` proxy, the download route handlers, Server Actions.
 *
 * The session is checked first, as the middleware does: without one, or with the access token
 * expired (the portal session ends then, ACC-11), it gives nothing even if the cookie is there.
 */
export async function getAccessToken(): Promise<string | null> {
  // `auth` is overloaded in v5: here it is the session getter.
  const session = await (auth as unknown as () => Promise<Session | null>)();
  if (!session) return null;
  const expiresAt = (session as { expiresAt?: number }).expiresAt;
  if (typeof expiresAt === 'number' && expiresAt > 0 && expiresAt <= Date.now()) return null;

  // Only the cookie: `getToken` would otherwise also take an `Authorization` header of the
  // incoming request as the session.
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return null;

  for (const secureCookie of COOKIE_VARIANTS) {
    const token = await getToken({ req: { headers: { cookie } }, secret, secureCookie });
    if (token?.accessToken) return token.accessToken as string;
  }
  return null;
}
