import React, { Suspense } from 'react';
import { SessionMonitor } from '@/components/SessionMonitor';
import { CrumbsProvider } from '@/shared/components/layout';
import { Loader } from '@/shared/components/ui';
import { ShellSidebar } from './ShellSidebar';
import styles from './styles.module.scss';
import { ThemedToastContainer } from './ThemedToastContainer';
import { Topbar } from './Topbar';

interface AppShellProps {
  readonly isExternalUser: boolean;
  readonly userName: string;
  readonly children: React.ReactNode;
}

/**
 * The shell of a signed-in person (requirement 134): the sidebar (ACC-14), the topbar with the
 * crumbs (ACC-20) and the content. The (loggedin) layout mounts it, and so does the 404 when
 * there is a session (ACC-21).
 */
export function AppShell({ isExternalUser, userName, children }: AppShellProps) {
  return (
    <CrumbsProvider>
      <div className={styles.layoutContainer}>
        <SessionMonitor />
        <aside className={styles.sidebarContainer}>
          <ShellSidebar isExternalUser={isExternalUser} userName={userName} />
        </aside>
        <div className={styles.column}>
          <Topbar canLoadHours={!isExternalUser} />
          <main className={styles.mainContainer}>
            <Suspense fallback={<Loader label="Cargando..." />}>{children}</Suspense>
          </main>
        </div>
        <ThemedToastContainer />
      </div>
    </CrumbsProvider>
  );
}
