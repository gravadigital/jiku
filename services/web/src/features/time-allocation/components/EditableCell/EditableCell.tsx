'use client';

import React, { useState } from 'react';
import { Input } from '@/shared/components/ui/Input';
import { cn } from '@/shared/utils/cn';
import { cellTint } from '../../utils/cellTint';
import styles from './EditableCell.module.scss';

interface EditableCellProps {
  readonly personId: number;
  readonly projectId: number;
  /** Nombre completo de la persona, para el nombre accesible del campo (TS-95). */
  readonly personName: string;
  /** Nombre del proyecto, para el nombre accesible del campo (TS-95). */
  readonly projectName: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly hoursPerDay: number;
  readonly isOverallocated?: boolean;
}

/**
 * One cell of the matrix (`.cell` of the design, requirement 134): the percentage typed in place,
 * its hours beside it, tinted by the share of the person's week.
 *
 * Memoized (requirement 704): the grid has one cell per project and person, and a change to one percentage
 * must not render the other thousands again. The parent passes a stable `onChange` per cell.
 */
export const EditableCell = React.memo(function EditableCell(props: EditableCellProps) {
  const { personName, projectName, value, onChange, hoursPerDay, isOverallocated = false } = props;
  const [inputValue, setInputValue] = useState(value.toString());
  const [shownValue, setShownValue] = useState(value);

  // The text follows the value when the value changes from outside (a preload, a saved week). It
  // is adjusted while rendering, not in an effect (requirement 704): the grid mounts thousands of
  // cells, and an effect per cell is work after every one of them is already on screen.
  if (value !== shownValue) {
    setShownValue(value);
    setInputValue(value.toString());
  }

  const handleChange = (newValue: string) => {
    setInputValue(newValue);
    const numValue = parseFloat(newValue) || 0;
    onChange(numValue);
  };

  const percentage = parseFloat(inputValue) || 0;
  const hours = (percentage / 100) * hoursPerDay * 5;
  // Rounded first: 80% of 30h is 24.000000000000004, which must read «24h», not «24.0h».
  const rounded = Math.round(hours * 10) / 10;
  const hoursLabel = rounded % 1 === 0 ? `${rounded}h` : `${rounded.toFixed(1)}h`;

  return (
    <span
      className={cn(styles.cell, {
        [styles.overallocated]: isOverallocated,
        [styles.empty]: percentage === 0,
      })}
      style={{ background: cellTint(percentage) }}
    >
      <Input
        variant="text"
        // The accessible name as `aria-label`, not as a hidden <label> (requirement 704): the same name, and
        // two DOM nodes fewer in each of the grid's thousands of cells.
        label=""
        ariaLabel={`Porcentaje de capacidad de ${personName} en ${projectName}`}
        value={inputValue}
        onChange={handleChange}
      />
      <span className={styles.pct}>%</span>
      <span className={styles.hours}>{hoursLabel}</span>
    </span>
  );
});
