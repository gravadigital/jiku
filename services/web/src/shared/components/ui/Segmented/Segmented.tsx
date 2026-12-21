'use client';
import React from 'react';
import { cn } from '@/shared/utils/cn';
import { Icon, type IconName } from '../Icon';
import styles from './Segmented.module.scss';

export interface SegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  /** A 14px icon before the label (`.ic-14`, 6px apart), e.g. `lock` «Interno», `globe` «Público». */
  readonly icon?: IconName;
}

export interface SegmentedProps<T extends string = string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Accessible name of the group. */
  readonly label: string;
  /** `sm` is the 30px one of the screens' toolbars; `md` the 38px one of the catalog. */
  readonly size?: 'sm' | 'md';
  /**
   * `strong`: the chosen option stays on `--secondary` in dark mode too (`.seg button.on` of the
   * screens, «Presente / Ausente» of «Carga de horas»); by default it is the raised one in dark.
   */
  readonly tone?: 'default' | 'strong';
  /** The choice cannot change (the mode of a load being edited, requirement 789). */
  readonly disabled?: boolean;
}

/** `.seg` of the design package (requirement 134): one choice among a few, side by side. */
export function Segmented<T extends string = string>({
  options,
  value,
  onChange,
  label,
  size = 'sm',
  tone = 'default',
  disabled = false,
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(styles.seg, styles[size], { [styles.strong]: tone === 'strong' })}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            className={cn(styles.option, { [styles.on]: on })}
            onClick={() => onChange(option.value)}
          >
            {option.icon && <Icon name={option.icon} size={14} />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
