'use client';
import React, { MouseEventHandler } from 'react';
import { cn } from '@/shared/utils/cn';
import { Icon, type IconName, type IconSize } from '../Icon';
import styles from './IconButton.module.scss';

/**
 * Icon button of the identity (requirement 134, `.btn-icon`): no visible text, so the label is
 * required and is both the accessible name and the tooltip (`title`).
 *
 * - `bordered` (default): 32px with border on the surface (`.btn-icon`); `lg` is 40px.
 * - `bare`: transparent, no border (download / remove of an attachment row), 28px.
 * - `primary`: filled with the accent (`.btn-icon.primary`).
 * - `sidebar`: the 28px controls of the sidebar footer (theme, «Cerrar sesión»), on the dark
 *   sidebar in both modes.
 */
export type IconButtonTone = 'bordered' | 'bare' | 'primary' | 'sidebar';
export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps {
  readonly icon: IconName;
  readonly label: string;
  readonly onClick?: MouseEventHandler<HTMLButtonElement>;
  readonly tone?: IconButtonTone;
  readonly size?: IconButtonSize;
  readonly disabled?: boolean;
  readonly type?: 'button' | 'submit';
  readonly 'aria-expanded'?: boolean;
  readonly 'aria-haspopup'?: 'menu' | 'listbox' | 'dialog' | true;
}

const TONE_CLASS: Record<IconButtonTone, string> = {
  bordered: styles.bordered,
  bare: styles.bare,
  primary: styles.primary,
  sidebar: styles.sidebar,
};

const SIZE_CLASS: Record<IconButtonSize, string> = {
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
};

// `.ic` is 16px in every `.btn-icon`, the 28px sidebar controls included; only the bare 28px
// buttons of the rows carry `.ic-14`.
function iconSize(tone: IconButtonTone, size: IconButtonSize): IconSize {
  if (size === 'lg') return 18;
  if (size === 'sm' && tone !== 'sidebar') return 14;
  return 16;
}

export function IconButton({
  icon,
  label,
  onClick,
  tone = 'bordered',
  size,
  disabled = false,
  type = 'button',
  ...aria
}: IconButtonProps) {
  const resolvedSize = size ?? (tone === 'bare' || tone === 'sidebar' ? 'sm' : 'md');
  return (
    <button
      type={type}
      className={cn(styles.iconButton, TONE_CLASS[tone], SIZE_CLASS[resolvedSize])}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      {...aria}
    >
      <Icon name={icon} size={iconSize(tone, resolvedSize)} />
    </button>
  );
}
