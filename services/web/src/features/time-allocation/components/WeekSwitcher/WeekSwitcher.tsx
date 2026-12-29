'use client';

import React from 'react';
import { Button } from '@/shared/components/ui/Button';
import { Icon } from '@/shared/components/ui/Icon';
import styles from './WeekSwitcher.module.scss';

interface WeekSwitcherProps {
  readonly onPrevious: () => void;
  readonly onCurrent: () => void;
  readonly onNext: () => void;
  /** The week shown is the current one: «Esta semana» is marked and does nothing. */
  readonly isCurrentWeek: boolean;
  /** The range shown, announced when it changes. */
  readonly rangeLabel: string;
}

/**
 * The week navigator of the design (`.wk`, requirement 134): previous, «Esta semana», next, in one
 * bordered group. Candidate to replace the shared `WeekNav`, which has the previous look.
 */
export function WeekSwitcher({
  onPrevious,
  onCurrent,
  onNext,
  isCurrentWeek,
  rangeLabel,
}: WeekSwitcherProps) {
  return (
    <nav className={styles.wk} aria-label="Navegación de semana">
      <Button variant="tertiary" size="sm" aria-label="Semana anterior" onClick={onPrevious}>
        <Icon name="chevronLeft" />
      </Button>
      <Button variant="tertiary" size="sm" onClick={onCurrent} disabled={isCurrentWeek}>
        Esta semana
      </Button>
      <Button variant="tertiary" size="sm" aria-label="Semana siguiente" onClick={onNext}>
        <Icon name="chevronRight" />
      </Button>
      <span className={styles.live} aria-live="polite" role="status">
        {rangeLabel}
      </span>
    </nav>
  );
}
