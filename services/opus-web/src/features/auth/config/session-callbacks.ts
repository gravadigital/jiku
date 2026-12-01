import type { Account, Session, User } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { buildSessionUser, subFromAccount } from './session-identity';

/**
 * What goes into the encrypted session cookie. The access token is kept here, and only here:
 * the browser cannot read the cookie, and only the server reads the token back from it
 * (`src/lib/access-token.ts`). Its shape is the same as before #630, so open sessions keep
 * working.
 */
export async function jwtCallback({
  token,
  user,
  account,
}: {
  token: JWT;
  user?: User | null;
  account?: Account | null;
}): Promise<JWT> {
  token.user ??= user;
  token.accessToken ??= account?.access_token;
  // Only for the end session in the provider at «Cerrar sesión» (DEC-T38), read back by
  // `src/lib/idp-logout.ts`. Never in the session the browser gets.
  token.idToken ??= account?.id_token;
  token.refreshToken ??= account?.refresh_token;
  token.expiresAt ??= (account?.expires_at ?? 0) * 1000;
  // The Zitadel `sub`, rescued from `account.providerAccountId`: NextAuth v5 replaces the `id`
  // `profile()` returns with a random UUID, and the api looks `users` up by the `sub`. See
  // `session-identity.ts`. `account` only arrives at sign-in, hence the `??=`.
  //
  // It goes in its own key and NOT in `token.sub`, which the library already sets to that same
  // UUID before calling this callback: a `token.sub ??= ...` would never run.
  token.identitySub ??= subFromAccount(account);
  token.error = null;
  return token;
}

/**
 * The session the application hands to the browser (`/api/auth/session`, `useSession`): only
 * the identity the screens use (id = the `sub`, name, email, roles) and the expiry. Never the
 * access token nor the identity token (ACC-17, DEC-T36).
 */
export async function sessionCallback({
  session,
  token,
}: {
  session: Session;
  token: JWT;
}): Promise<Session> {
  const tokenUser = token.user as {
    id: string;
    name?: string;
    email?: string;
    roles: string[];
  };
  return {
    user: buildSessionUser(tokenUser, token.identitySub, session.user),
    expires: session.expires,
    // The middleware needs it to refuse a session whose access token has expired (ACC-11).
    expiresAt: token.expiresAt as number,
  } as Session;
}
