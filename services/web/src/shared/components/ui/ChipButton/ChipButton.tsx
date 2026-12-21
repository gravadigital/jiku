'use client';
import React, { useCallback, useId, useRef, useState } from 'react';
import { cn } from '@/shared/utils/cn';
import { Icon } from '../Icon';
import { Pop, PopOption } from '../Pop';
import styles from './ChipButton.module.scss';

export interface ChipButtonOption {
  readonly value: string;
  readonly label: string;
}

interface ChipButtonBase {
  /** The name of what it picks («Estado», «Prioridad»), muted before the value. */
  readonly label: string;
  readonly options: readonly ChipButtonOption[];
  /** What the chip shows when nothing is chosen. */
  readonly emptyText?: string;
  readonly disabled?: boolean;
  readonly align?: 'start' | 'end';
  /** Something drawn before the value, such as a pill dot or a mini track. */
  readonly leading?: React.ReactNode;
}

interface ChipButtonSingle extends ChipButtonBase {
  readonly multiple?: false;
  readonly value: string | null;
  readonly onChange: (value: string) => void;
}

interface ChipButtonMultiple extends ChipButtonBase {
  readonly multiple: true;
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
}

export type ChipButtonProps = ChipButtonSingle | ChipButtonMultiple;

/**
 * `.chipbtn` of the design package (requirement 134): a 30px chip with the name of the field
 * and its value, opening a `.pop` menu with the options. One choice closes the menu; several
 * keep it open.
 */
export function ChipButton(props: ChipButtonProps) {
  const { label, options, emptyText = 'Sin definir', disabled = false, align = 'start', leading } = props;
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);

  const selectedValues: readonly string[] = props.multiple
    ? props.value
    : props.value !== null
      ? [props.value]
      : [];
  const shown = options.filter((option) => selectedValues.includes(option.value)).map((o) => o.label);
  const valueText = shown.length === 0 ? emptyText : shown.join(', ');

  const choose = (value: string) => {
    if (props.multiple) {
      const next = props.value.includes(value)
        ? props.value.filter((v) => v !== value)
        : [...props.value, value];
      props.onChange(next);
      return;
    }
    props.onChange(value);
    setOpen(false);
    anchorRef.current?.focus();
  };

  return (
    <span className={styles.wrapper}>
      <button
        ref={anchorRef}
        type="button"
        className={cn(styles.chip, { [styles.open]: open })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={styles.key}>{label}</span>
        {leading}
        <span className={styles.value}>{valueText}</span>
        <span className={styles.chev} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        align={align}
        id={menuId}
        role="menu"
        ariaLabel={label}
      >
        {options.map((option) => (
          <PopOption
            key={option.value}
            kind={props.multiple ? 'checkbox' : 'radio'}
            label={option.label}
            selected={selectedValues.includes(option.value)}
            onSelect={() => choose(option.value)}
          />
        ))}
      </Pop>
    </span>
  );
}
