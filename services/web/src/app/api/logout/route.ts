import { handleLogout } from '@/lib/idp-logout';

/**
 * «Cerrar sesión»: deletes the session of the internal frontend and sends the browser to the
 * identity provider's end session, which comes back to `/login` (ACC-13, ACC-E9, DEC-27). A
 * route handler and not a Server Action: it answers the browser with the page that POSTs to
 * the provider, or with the redirect to it.
 */
export async function POST(request: Request) {
  return handleLogout(request, process.env.AUTH_URL ?? process.env.NEXTAUTH_URL);
}
