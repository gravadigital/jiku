import React from 'react';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { teamTimeZone } from '@/lib/team-time-zone';
import { AppShell } from './AppShell';

export const dynamic = 'force-dynamic';

export default async function Layout({ children }: { readonly children: React.ReactNode }) {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  if (session.user?.roles?.includes('external-user')) {
    redirect('/unauthorized');
  }

  const isExternalUser = session.user?.roles?.includes('external-user') ?? false;
  const userName = session.user?.name ?? '';

  return (
    <AppShell isExternalUser={isExternalUser} userName={userName} timeZone={teamTimeZone()}>
      {children}
    </AppShell>
  );
}
