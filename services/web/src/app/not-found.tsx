import React from 'react';
import { auth } from '@/lib/auth';
import { NotFoundContent } from '@/shared/components/layout/NotFoundContent';
import { StandalonePage } from '@/shared/components/layout/StandalonePage';
import { AppShell } from './(loggedin)/AppShell';

// ACC-21: with a session (of the team) the 404 goes inside the shell, so the menu is at hand;
// without one, in the frame of the pages outside it.
export default async function NotFound() {
  const session = await auth();
  const roles = session?.user?.roles ?? [];

  if (session && !roles.includes('external-user')) {
    return (
      <AppShell isExternalUser={false} userName={session.user?.name ?? ''}>
        <NotFoundContent />
      </AppShell>
    );
  }

  return (
    <StandalonePage>
      <NotFoundContent />
    </StandalonePage>
  );
}
