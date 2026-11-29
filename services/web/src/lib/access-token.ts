import { headers } from 'next/headers';
import { getToken } from 'next-auth/jwt';
import { auth } from './auth';

// The two names Auth.js gives the session cookie: `__Secure-` behind https (the installations),
// the plain one over http (the local stack).
const COOKIE_VARIANTS = [true, false];

/**
 * The person's access token, for the server to call the api. It is read from the encrypted
 * session cookie, never from the session the browser gets, which does not carry it (ACC-17,
 * DEC-T36). Server only: Server Actions and route handlers.
 *
 * `auth()` first, so a session that is over (expired token, 12 hours) gives nothing even if
 * the cookie is still there.
 */
export async function getAccessToken(): Promise<string | null> {
  const session = await auth();
  if (!session) return null;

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
