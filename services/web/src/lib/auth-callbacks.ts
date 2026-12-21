import type { Account, Session, User } from 'next-auth';
import type { JWT } from 'next-auth/jwt';

const getAccessTokenSub = (accessToken?: string): string | null => {
  if (!accessToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64').toString());
    return payload.sub ?? null;
  } catch {
    return null;
  }
};

/**
 * What goes into the encrypted session cookie. The access token is kept here, and only here:
 * the browser cannot read the cookie, and only the server reads the token back from it
 * (`access-token.ts`). The identity token too, for the end session in the provider (#638). Its shape is the same as before #630, so open sessions keep working.
 */
export async function jwtCallback({
  token,
  user,
  account,
}: {
  token: JWT;
  user?: User | null;
  account?: Account | null;
}): Promise<JWT | null> {
  if (account && user) {
    return {
      ...token,
      user,
      accessToken: account.access_token,
      // Only for the end session in the provider at «Cerrar sesión» (DEC-T38), read back by
      // `idp-logout.ts`. Never in the session the browser gets.
      idToken: account.id_token,
      expiresAt: account.expires_at,
      zitadelSub: getAccessTokenSub(account.access_token) ?? undefined,
    };
  }

  token.user ??= user ?? undefined;

  if (token.expiresAt && Date.now() > (token.expiresAt as number) * 1000) {
    console.warn('Access token has expired - user needs to re-authenticate');
    return null;
  }

  return token;
}

/**
 * The session the application hands to the browser (`/api/auth/session`, `useSession`): only
 * the identity the screens use and the expiry. Never the access or identity token (ACC-17,
 * DEC-T36).
 */
export async function sessionCallback({
  session,
  token,
}: {
  session: Session;
  token: JWT;
}): Promise<Session> {
  const user: Session['user'] = {
    id: token.user?.id ?? session.user?.id,
    roles: token.user?.roles ?? [],
    zitadelId: token.zitadelSub ?? undefined,
  } as Session['user'];
  // ACC-12: the name of the person, for the identity of the sidebar footer.
  const name = session.user?.name || token.user?.name;
  if (name) user.name = name;
  if (session.user?.email) user.email = session.user.email;

  return { user, expires: session.expires } as Session;
}
