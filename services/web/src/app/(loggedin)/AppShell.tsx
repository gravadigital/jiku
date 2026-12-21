import React from 'react';
import { SessionMonitor } from '@/components/SessionMonitor';
import { CrumbsProvider } from '@/shared/components/layout';
import { ShellFrame } from './ShellFrame';
import { ShellSidebar } from './ShellSidebar';
import { ThemedToastContainer } from './ThemedToastContainer';
import { Topbar } from './Topbar';

interface AppShellProps {
  readonly isExternalUser: boolean;
  readonly userName: string;
  readonly children: React.ReactNode;
}

/**
 * The shell of a signed-in person (requirement 134): the sidebar (ACC-14), the topbar with the
 * crumbs (ACC-20) and the content. The (loggedin) layout mounts it; a 404 under it drops to the
 * standalone frame (ACC-21, see ShellFrame).
 */
export function AppShell({ isExternalUser, userName, children }: AppShellProps) {
  return (
    <CrumbsProvider>
      <ShellFrame
        sidebar={<ShellSidebar isExternalUser={isExternalUser} userName={userName} />}
        topbar={<Topbar canLoadHours={!isExternalUser} />}
        extras={
          <>
            <SessionMonitor />
            <ThemedToastContainer />
          </>
        }
      >
        {children}
      </ShellFrame>
    </CrumbsProvider>
  );
}
