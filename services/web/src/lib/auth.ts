import NextAuth from 'next-auth';
import Zitadel from 'next-auth/providers/zitadel';
import { jwtCallback, sessionCallback } from './auth-callbacks';
import { buildProfile } from './auth-profile';

const { ZITADEL_CLIENT_ID, ZITADEL_ISSUER, ZITADEL_CLIENT_SECRET, ZITADEL_PROJECT_ID } =
  process.env;

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  session: {
    strategy: 'jwt',
    maxAge: 12 * 60 * 60,
  },
  callbacks: {
    jwt: jwtCallback,
    session: sessionCallback,
  },
  providers: [
    Zitadel({
      authorization: {
        params: {
          scope:
            'openid profile email urn:zitadel:iam:org:projects:roles ' +
            `urn:zitadel:iam:org:project:id:${ZITADEL_PROJECT_ID}:aud`,
        },
      },
      clientId: ZITADEL_CLIENT_ID || '',
      clientSecret: ZITADEL_CLIENT_SECRET || '',
      issuer: ZITADEL_ISSUER || '',
      // ACC-12: the name too, for the identity of the sidebar footer.
      async profile(profile, tokens) {
        return buildProfile(profile, {
          issuer: ZITADEL_ISSUER || '',
          projectId: ZITADEL_PROJECT_ID || '',
          accessToken: tokens.access_token,
        });
      },
    }),
  ],
});
