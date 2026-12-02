'use client';

import React, { useEffect, useState } from 'react';
import { Input } from '@/shared/components/ui/Input';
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
 * Memoized (requirement 704): the grid has one cell per project and person, and a change to one percentage
 * must not render the other thousands again. The parent passes a stable `onChange` per cell.
 */
export const EditableCell = React.memo(function EditableCell(props: EditableCellProps) {
  const { personName, projectName, value, onChange, hoursPerDay, isOverallocated = false } = props;
  const [inputValue, setInputValue] = useState(value.toString());

  // Sync inputValue with value prop when it changes
  useEffect(() => {
    setInputValue(value.toString());
  }, [value]);

  const handleChange = (newValue: string) => {
    setInputValue(newValue);
    const numValue = parseFloat(newValue) || 0;
    onChange(numValue);
  };

  const hours = (parseFloat(inputValue) / 100 || 0) * hoursPerDay * 5;
  const hoursLabel = hours % 1 === 0 ? `${hours}h` : `${hours.toFixed(1)}h`;

  return (
    <span className={isOverallocated ? styles.overallocated : undefined}>
      <Input
        variant="text"
        // The accessible name as `aria-label`, not as a hidden <label> (requirement 704): the same name, and
        // two DOM nodes fewer in each of the grid's thousands of cells.
        label=""
        ariaLabel={`Porcentaje de capacidad de ${personName} en ${projectName}`}
        value={inputValue}
        onChange={handleChange}
      />
      <span className={styles.hours}>{hoursLabel}</span>
    </span>
  );
});
