'use client';

import React, { useRef } from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './ChoiceChips.module.scss';

export interface ChoiceChip {
  readonly value: string;
  readonly label: string;
}

interface ChoiceChipsProps {
  /** Accessible name of the group; also the caption on its left when `caption` is set. */
  readonly label: string;
  readonly options: readonly ChoiceChip[];
  /** The value checked, or null when none is. */
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  /** Shows the label as the `.label-caps` caption of the row (the hours and minutes rows). */
  readonly caption?: boolean;
  /** Numbers in mono (hours, minutes). */
  readonly mono?: boolean;
  readonly children?: React.ReactNode;
}

/**
 * A single choice among a few chips (`.chip-opt`, checked in green with `.on`), as a radio group
 * with arrow keys: the hours, the minutes and the absence reasons of «Carga de horas»
 * (requirement 134). Candidate to move to shared next to `ChipOption`, which toggles instead.
 */
export function ChoiceChips({
  label,
  options,
  value,
  onChange,
  caption = false,
  mono = false,
  children,
}: ChoiceChipsProps) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const checkedIndex = options.findIndex((option) => option.value === value);
  const focusable = checkedIndex >= 0 ? checkedIndex : 0;

  const move = (index: number) => {
    const next = (index + options.length) % options.length;
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      move(index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(index - 1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onChange(options[index].value);
    }
  };

  return (
    <div className={styles.row}>
      {caption && (
        <span className={styles.caption} aria-hidden="true">
          {label}
        </span>
      )}
      <div role="radiogroup" aria-label={label} className={styles.group}>
        {options.map((option, index) => {
          const checked = option.value === value;
          return (
            <div
              key={option.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              role="radio"
              aria-checked={checked}
              tabIndex={index === focusable ? 0 : -1}
              className={cn(styles.chip, { [styles.on]: checked, [styles.mono]: mono })}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {option.label}
            </div>
          );
        })}
      </div>
      {children}
    </div>
  );
}
