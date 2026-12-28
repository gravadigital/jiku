'use client';

import React from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './ViewTabs.module.scss';

export interface ViewTabsOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  /** Shown after the label in mono (`.vtabs .n`). */
  readonly count?: number;
}

interface ViewTabsProps<T extends string = string> {
  readonly options: readonly ViewTabsOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Accessible name of the group. */
  readonly label: string;
}

/**
 * `.vtabs` of the design package (requirement 134): the small switch of a card head, on
 * `--surface-2` with the chosen option raised. Candidate to move to shared/components/ui.
 */
export function ViewTabs<T extends string = string>({ options, value, onChange, label }: ViewTabsProps<T>) {
  return (
    <div role="group" aria-label={label} className={styles.vtabs}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            className={cn(styles.option, { [styles.on]: on })}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count !== undefined && (
              <>
                {' '}
                <span className={styles.count}>{option.count}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
