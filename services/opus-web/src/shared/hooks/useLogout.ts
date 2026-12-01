import { submitLogout } from '@/lib/submit-logout';

/**
 * «Cerrar sesión» of the portal (sidebar, mobile menu, no-projects screen): deletes the portal's
 * session and ends the person's session in the identity provider too (ACC-13).
 */
export function useLogout() {
  return () => submitLogout();
}
