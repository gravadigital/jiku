'use client';

import { LOGOUT_PATH } from '@/lib/submit-logout';
import { Button } from '@/shared/components/ui/Button';

// «Cerrar sesión» posts this form to the logout route, which deletes the application's session
// and ends the person's session in the identity provider too, so another account can sign in
// (ACC-13). The DS Button is a Client Component, hence this client wrapper.
export function SignOutButton() {
  return (
    <form method="post" action={LOGOUT_PATH}>
      <Button variant="session" onClick={(event) => event.currentTarget.form?.requestSubmit()}>
        Cerrar sesión
      </Button>
    </form>
  );
}
