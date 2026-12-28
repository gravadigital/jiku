import React from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './Priority.module.scss';

/** The product's priorities (DEC-33: the product's values prevail over the design's). */
export type PriorityLevel = 'urgente' | 'alta' | 'media' | 'baja' | 'sin_prioridad';

const LEVEL_CLASS: Record<PriorityLevel, string> = {
  urgente: styles.alta,
  alta: styles.alta,
  media: styles.media,
  baja: styles.baja,
  sin_prioridad: styles.baja,
};

export interface PriorityProps {
  readonly level: PriorityLevel;
  readonly label: string;
}

/**
 * `.prio` of the design package (requirement 134): a 6px dot and the label. «Urgente» shares the
 * red of «Alta» (the design has no fourth level); without priority it is neutral like «Baja».
 */
export function Priority({ level, label }: PriorityProps) {
  return (
    <span className={cn(styles.prio, LEVEL_CLASS[level])}>
      <i className={styles.dot} aria-hidden="true" />
      {label}
    </span>
  );
}
