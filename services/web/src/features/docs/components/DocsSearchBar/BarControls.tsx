'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '@/shared/components/ui/Icon';
import { Pop, PopOption } from '@/shared/components/ui/Pop';
import { cn } from '@/shared/utils/cn';
import styles from './BarControls.module.scss';

interface CheckToggleProps {
  readonly label: string;
  readonly pressed: boolean;
  readonly disabled?: boolean;
  readonly onToggle: () => void;
}

/**
 * `.ibtn` with a `.cbx` of the design's bar (requirement 134): a 36px button with a checkbox
 * square that fills when it is on. Pressed or not, as `aria-pressed`.
 */
export function CheckToggle({ label, pressed, disabled = false, onToggle }: CheckToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      className={styles.ibtn}
      onClick={onToggle}
    >
      <span className={cn(styles.cbx, { [styles.cbxOn]: pressed })} aria-hidden="true">
        {pressed && <Icon name="check" size={12} />}
      </span>
      {label}
    </button>
  );
}

interface SortMenuProps {
  /** The name of what it picks («Ordenar por»): said to whoever does not see the sort icon. */
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/**
 * The order of the design's bar: an `.ibtn` with the sort icon, the order chosen and a chevron,
 * opening the menu of orders.
 */
export function SortMenu({ label, options, value, onChange }: SortMenuProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  const current = options.find((option) => option.value === value)?.label ?? '';

  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={styles.ibtn}
        aria-label={`${label}: ${current}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <span className={styles.icon}>
          <Icon name="sort" size={14} />
        </span>
        <span>{current}</span>
        <span className={styles.icon}>
          <Icon name="chevronDown" size={14} />
        </span>
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        align="end"
        id={menuId}
        role="menu"
        ariaLabel={label}
      >
        {options.map((option) => (
          <PopOption
            key={option.value}
            kind="radio"
            label={option.label}
            selected={option.value === value}
            onSelect={() => {
              onChange(option.value);
              setOpen(false);
              anchorRef.current?.focus();
            }}
          />
        ))}
      </Pop>
    </span>
  );
}
