'use client';
import React from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './ChipOption.module.scss';

export interface ChipOptionProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onToggle: () => void;
  readonly disabled?: boolean;
  /** How many results the option gives, beside its label (04-filtros-y-listados of the design). */
  readonly count?: number;
}

/** `.chip-opt` of the design package (requirement 134): a choice that toggles on and off. */
export function ChipOption({
  label,
  selected,
  onToggle,
  disabled = false,
  count,
}: ChipOptionProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      className={cn(styles.chip, { [styles.on]: selected })}
      onClick={onToggle}
    >
      {label}
      {count !== undefined && <span className={styles.count}>{count}</span>}
    </button>
  );
}
