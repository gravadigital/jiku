import { submitLogout } from '@/lib/submit-logout';

/** «Cerrar sesión»: the application's session and the identity provider's (ACC-13). */
export function useLogout() {
  return { logout: submitLogout };
}
