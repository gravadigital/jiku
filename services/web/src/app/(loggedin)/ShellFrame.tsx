'use client';

import React, { createContext, Suspense, useContext, useLayoutEffect, useState } from 'react';
import { BrandLogo } from '@/shared/components/layout/BrandLogo';
import standalone from '@/shared/components/layout/StandalonePage/StandalonePage.module.scss';
import { Loader } from '@/shared/components/ui/Loader';
import styles from './styles.module.scss';

const StandaloneSetter = createContext<((value: boolean) => void) | null>(null);

interface ShellFrameProps {
  readonly sidebar: React.ReactNode;
  readonly topbar: React.ReactNode;
  /** Mounted in both frames: the session monitor, the toasts. */
  readonly extras: React.ReactNode;
  readonly children: React.ReactNode;
}

/**
 * The frame of the shell (requirement 134): the sidebar (ACC-14), the column with the top bar
 * (ACC-20) and the content. A screen that answers «not found» renders under the (loggedin) layout
 * (Next keeps the layouts above a `notFound()`), so the frame can drop to the standalone one —
 * only the logo bar, as the reference draws the 404 (ACC-21): the sidebar and the top bar leave
 * the DOM. The content keeps its place in the tree, so switching does not remount it.
 */
export function ShellFrame({ sidebar, topbar, extras, children }: ShellFrameProps) {
  const [isStandalone, setStandalone] = useState(false);

  return (
    <StandaloneSetter.Provider value={setStandalone}>
      <div className={isStandalone ? standalone.page : styles.layoutContainer}>
        {isStandalone ? null : <aside className={styles.sidebarContainer}>{sidebar}</aside>}
        <div className={isStandalone ? styles.standaloneColumn : styles.column}>
          {isStandalone ? (
            <header className={standalone.header}>
              <BrandLogo height={26} />
            </header>
          ) : (
            topbar
          )}
          <main className={isStandalone ? standalone.main : styles.mainContainer}>
            <Suspense fallback={<Loader label="Cargando..." />}>{children}</Suspense>
          </main>
        </div>
        {extras}
      </div>
    </StandaloneSetter.Provider>
  );
}

/**
 * Rendered by a screen of the shell that must show without it (the 404 of ACC-21): while it is
 * mounted, the frame is the standalone one. Outside a ShellFrame it does nothing.
 */
export function StandaloneFrame({ children }: { readonly children: React.ReactNode }) {
  const setStandalone = useContext(StandaloneSetter);
  useLayoutEffect(() => {
    if (!setStandalone) return undefined;
    setStandalone(true);
    return () => setStandalone(false);
  }, [setStandalone]);
  return <>{children}</>;
}
