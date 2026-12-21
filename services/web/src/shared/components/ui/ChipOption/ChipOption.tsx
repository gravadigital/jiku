'use client';
import React from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './ChipOption.module.scss';

export interface ChipOptionProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onToggle: () => void;
  readonly disabled?: boolean;
}

/** `.chip-opt` of the design package (requirement 134): a choice that toggles on and off. */
export function ChipOption({ label, selected, onToggle, disabled = false }: ChipOptionProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      className={cn(styles.chip, { [styles.on]: selected })}
      onClick={onToggle}
    >
      {label}
    </button>
  );
}
