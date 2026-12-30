import React from 'react';
import { BrandLogo } from '../BrandLogo';
import styles from './StandalonePage.module.scss';

/**
 * The frame of the pages outside the shell (requirement 134: «sin permisos», 404, the sign-in
 * error): a 64px header with the logo and the content centred on the canvas.
 */
export function StandalonePage({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <BrandLogo height={26} />
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
