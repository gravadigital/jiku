'use client';

import { useCrumbs } from '@/shared/components/layout';
import { Breadcrumbs } from '@/shared/components/ui/Breadcrumbs';
import { ButtonLink } from '@/shared/components/ui/Button';
import styles from './Topbar.module.scss';

interface TopbarProps {
  /** External users do not load hours: they do not get the shortcut. */
  readonly canLoadHours: boolean;
}

/**
 * The topbar of the shell (ACC-20): where the person is, as crumbs, and the shortcut to load
 * hours. There is no global search (requirement 787 decides it).
 */
export function Topbar({ canLoadHours }: TopbarProps) {
  const crumbs = useCrumbs();
  return (
    <header className={styles.topbar}>
      <Breadcrumbs crumbs={crumbs} className={styles.crumbs} />
      {canLoadHours && (
        <ButtonLink
          href="/worked-times"
          variant="tertiary"
          size="sm"
          iconName="clock"
          className={styles.action}
        >
          Cargar horas
        </ButtonLink>
      )}
    </header>
  );
}
