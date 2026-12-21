'use client';
import React, { useEffect, useRef } from 'react';
import { cn } from '@/shared/utils/cn';
import { Icon } from '../Icon';
import styles from './Pop.module.scss';

export interface PopProps {
  readonly open: boolean;
  /** Called on Escape and on a click outside the pop and outside `anchorRef`. */
  readonly onClose: () => void;
  /** The trigger: a click on it is not a click outside. */
  readonly anchorRef?: React.RefObject<HTMLElement | null>;
  readonly align?: 'start' | 'end';
  readonly width?: number;
  readonly children: React.ReactNode;
  readonly className?: string;
  readonly id?: string;
  readonly role?: 'menu' | 'dialog' | 'listbox';
  readonly ariaLabel?: string;
}

/**
 * `.pop` of the design package (requirement 134): the floating panel of menus, filters and
 * pickers, on the raised surface with radius 10 and the menu shadow, over the content (z 20).
 * It is placed under its trigger: the parent needs `position: relative`.
 */
export function Pop({
  open,
  onClose,
  anchorRef,
  align = 'start',
  width,
  children,
  className,
  id,
  role,
  ariaLabel,
}: PopProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        anchorRef?.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      id={id}
      role={role}
      aria-label={ariaLabel}
      className={cn(styles.pop, styles[align], className)}
      style={width ? { width } : undefined}
    >
      {children}
    </div>
  );
}

export interface PopOptionProps {
  readonly label: React.ReactNode;
  readonly selected?: boolean;
  readonly onSelect: () => void;
  /** `menuitemradio` for one choice, `menuitemcheckbox` for several, `menuitem` for actions. */
  readonly kind?: 'radio' | 'checkbox' | 'action';
  readonly disabled?: boolean;
}

const ROLE_BY_KIND = {
  radio: 'menuitemradio',
  checkbox: 'menuitemcheckbox',
  action: 'menuitem',
} as const;

/** `.opt-b`: a 32px row of a pop, with the check of the chosen one. */
export function PopOption({
  label,
  selected = false,
  onSelect,
  kind = 'radio',
  disabled = false,
}: PopOptionProps) {
  return (
    <button
      type="button"
      role={ROLE_BY_KIND[kind]}
      aria-checked={kind === 'action' ? undefined : selected}
      disabled={disabled}
      className={cn(styles.option, { [styles.selected]: selected })}
      onClick={onSelect}
    >
      {kind !== 'action' && (
        <span className={styles.mark} aria-hidden="true">
          {selected && <Icon name="check" size={14} />}
        </span>
      )}
      <span className={styles.optionLabel}>{label}</span>
    </button>
  );
}
