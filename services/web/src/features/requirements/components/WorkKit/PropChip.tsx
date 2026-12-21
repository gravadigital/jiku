'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
import { Icon, Pop, PopOption } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './WorkKit.module.scss';

export interface PropChipOption {
  readonly value: string;
  readonly label: string;
}

interface PropChipProps {
  /** The name of the property, muted before the value («Estado», «Prioridad»). */
  readonly label: string;
  /** What the chip shows as the value: a pill, a priority dot, plain text. */
  readonly display: React.ReactNode;
  readonly options: readonly PropChipOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}

/**
 * `.chipbtn` of the design package (requirement 134) for the editable properties of a detail
 * header: the value is drawn by the caller (a state pill with its lifecycle, a priority dot), and
 * the menu offers every value of the property. Choosing the current one does nothing.
 *
 * The shared `ChipButton` draws its value as plain text; this one takes any node, which the state
 * pill and the priority dot need. Candidate to move to shared.
 */
export function PropChip({
  label,
  display,
  options,
  value,
  onChange,
  disabled = false,
}: PropChipProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);

  const choose = (next: string) => {
    setOpen(false);
    anchorRef.current?.focus();
    if (next !== value) onChange(next);
  };

  const current = options.find((option) => option.value === value)?.label ?? '';

  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={cn(styles.chipbtn, { [styles.open]: open })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${label}: ${current}`}
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
      >
        <span className={styles.chipKey} aria-hidden="true">
          {label}
        </span>
        <span className={styles.chipValue} aria-hidden="true">
          {display}
        </span>
        <span className={styles.chev} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        id={menuId}
        role="menu"
        ariaLabel={label}
      >
        {options.map((option) => (
          <PopOption
            key={option.value}
            label={option.label}
            selected={option.value === value}
            onSelect={() => choose(option.value)}
          />
        ))}
      </Pop>
    </span>
  );
}
