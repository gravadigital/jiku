import 'next-auth';
import { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      roles: string[];
      zitadelId?: string;
    } & DefaultSession['user'];
  }

  interface User {
    id: string;
    roles: string[];
    zitadelId?: string;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    user?: {
      id: string;
      roles: string[];
      /** ACC-12: the name of the person, from the identity token or the userinfo. */
      name?: string | null;
    };
    accessToken?: string;
    idToken?: string;
    expiresAt?: number;
    zitadelSub?: string;
  }
}
