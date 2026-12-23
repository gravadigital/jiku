'use client';

import { GlobalSearch } from '@/features/search';
import { useCrumbs } from '@/shared/components/layout';
import { Breadcrumbs } from '@/shared/components/ui/Breadcrumbs';
import { ButtonLink } from '@/shared/components/ui/Button';
import styles from './Topbar.module.scss';

interface TopbarProps {
  /** External users do not load hours: they do not get the shortcut. */
  readonly canLoadHours: boolean;
}

/**
 * The topbar of the shell (ACC-20): where the person is, as crumbs, the global search (BSQ-01,
 * requirement 787) and the shortcut to load hours. When they do not fit, the crumbs are cut and the
 * search shrinks, without overlapping.
 */
export function Topbar({ canLoadHours }: TopbarProps) {
  const crumbs = useCrumbs();
  return (
    <header className={styles.topbar}>
      <Breadcrumbs crumbs={crumbs} className={styles.crumbs} />
      <GlobalSearch />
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
