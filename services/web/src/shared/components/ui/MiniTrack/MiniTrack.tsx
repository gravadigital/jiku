import React from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './MiniTrack.module.scss';

export interface MiniTrackStep {
  readonly key: string;
  readonly label: string;
}

export interface MiniTrackProps {
  readonly steps: readonly MiniTrackStep[];
  /** The current stage. A key outside `steps` (a terminal state) draws every step as done. */
  readonly currentKey: string;
  /** Steps to draw as done even if they come after the current one. */
  readonly doneKeys?: readonly string[];
}

type StepState = 'done' | 'now' | 'pending';

/**
 * The lifecycle in diamonds without names (`.mini-track`, requirement 134): what the «Estado»
 * chip of a detail header shows next to the state. The names are not drawn; the accessible name
 * says the current stage and where it is in the cycle.
 */
export function MiniTrack({ steps, currentKey, doneKeys }: MiniTrackProps) {
  const currentIndex = steps.findIndex((step) => step.key === currentKey);
  const stateOf = (key: string, index: number): StepState => {
    if (doneKeys?.includes(key)) return 'done';
    if (currentIndex === -1) return 'done';
    if (index === currentIndex) return 'now';
    return index < currentIndex ? 'done' : 'pending';
  };
  const label =
    currentIndex === -1
      ? 'Ciclo de vida completo'
      : `Ciclo de vida: ${steps[currentIndex].label}, etapa ${currentIndex + 1} de ${steps.length}`;

  return (
    <span className={styles.track} role="img" aria-label={label}>
      {steps.map((step, index) => {
        const state = stateOf(step.key, index);
        return (
          <span
            key={step.key}
            className={cn(styles.step, {
              [styles.done]: state === 'done',
              [styles.now]: state === 'now',
            })}
            data-state={state}
          >
            {index > 0 && <span className={styles.line} />}
            <span className={styles.diamond} />
          </span>
        );
      })}
    </span>
  );
}
