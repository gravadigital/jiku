'use client';
import React, { MouseEvent, MouseEventHandler } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn } from '@/shared/utils/cn';
import { Icon, type IconName } from '../Icon';
import { Loader } from '../Loader';
import styles from './Button.module.scss';

/**
 * Buttons of the identity (requirement 134, `.btn`): 40px, radius 8, Gabarito 600 14px.
 *
 * | Variant     | Design class     | Use |
 * |-------------|------------------|-----|
 * | `primary`   | `.btn-primary`   | The one main action of the view («Nuevo requisito», «Guardar cambios», «Pasar a …») |
 * | `tertiary`  | `.btn-tertiary`  | Secondary actions with a border («Editar», «Cancelar», «Cargar horas») |
 * | `ghost`     | `.btn-ghost`     | Section actions and links in green («Ver todos», «Adjuntar») |
 * | `secondary` | `.btn-secondary` | Deep blue fill (outlined in dark mode) |
 * | `danger`    | `.btn-danger`    | Destructive confirmation («Eliminar») |
 *
 * The variants of the previous system keep working and map to the new look: `secondary-nav` and
 * `secondary-dismiss` are tertiary, `session` is a large primary, `flow` a primary with its icon
 * after the label.
 */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'ghost'
  | 'danger'
  | 'secondary-nav'
  | 'secondary-dismiss'
  | 'session'
  | 'flow';

/** `.btn-sm` (32px), `.btn` (40px), `.btn-lg` (48px, login). */
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonBaseProps {
  /** The label. Can be omitted only in the FAB, which has no visible text. */
  readonly children?: React.ReactNode;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  /** A glyph drawn as text (kept for the existing uses: «+», «→»). */
  readonly icon?: string;
  /** A stroke icon of the set (`.ic`), drawn before the label (after it with `iconTrailing`). */
  readonly iconName?: IconName;
  readonly iconTrailing?: boolean;
  /** Full width (`.btn-block`). */
  readonly block?: boolean;
  /** `submit` only inside a form that submits natively. */
  readonly type?: 'button' | 'submit';
  readonly onClick?: MouseEventHandler<HTMLButtonElement>;
  /**
   * Navigates on click when there is no `onClick`. Kept for the existing «Volver» uses; a new
   * navigation uses `ButtonLink`, which is a real link.
   */
  readonly href?: string;
  /** Id of the element that explains the state of the button, for `aria-describedby`. */
  readonly ariaDescribedBy?: string;
  readonly title?: string;
}

interface ButtonFabProps extends ButtonBaseProps {
  readonly fab: true;
  /** Required in the FAB: it has no visible text. */
  readonly 'aria-label': string;
}

interface ButtonRegularProps extends ButtonBaseProps {
  readonly fab?: false;
  readonly 'aria-label'?: string;
}

export type ButtonProps = ButtonFabProps | ButtonRegularProps;

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: styles.primary,
  secondary: styles.secondary,
  tertiary: styles.tertiary,
  ghost: styles.ghost,
  danger: styles.danger,
  'secondary-nav': styles.secondaryNav,
  'secondary-dismiss': styles.secondaryDismiss,
  session: styles.session,
  flow: styles.flow,
};

const SIZE_CLASS: Record<ButtonSize, string | undefined> = {
  sm: styles.sm,
  md: undefined,
  lg: styles.lg,
};

/** The classes of a button, for a link that must look like one (`ButtonLink`). */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  block = false,
}: {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly block?: boolean;
} = {}): string {
  return cn(styles.button, VARIANT_CLASS[variant], SIZE_CLASS[size], { [styles.block]: block });
}

function ButtonContent({
  children,
  icon,
  iconName,
  iconTrailing,
  size,
}: Pick<ButtonBaseProps, 'children' | 'icon' | 'iconName' | 'iconTrailing' | 'size'>) {
  const iconNode = iconName ? (
    <Icon name={iconName} size={size === 'sm' ? 14 : 16} className={styles.icon} />
  ) : icon ? (
    <span className={styles.icon} aria-hidden="true">
      {icon}
    </span>
  ) : null;

  return (
    <>
      {!iconTrailing && iconNode}
      {children !== undefined && children !== null && (
        <span className={styles.label}>{children}</span>
      )}
      {iconTrailing && iconNode}
    </>
  );
}

export function Button(props: ButtonProps) {
  const { push } = useRouter();
  const {
    children,
    variant = 'primary',
    size = variant === 'session' ? 'lg' : 'md',
    disabled = false,
    loading = false,
    icon,
    iconName,
    iconTrailing = variant === 'flow',
    block = false,
    type = 'button',
    onClick,
    href,
    ariaDescribedBy,
    title,
    fab = false,
  } = props;
  // While loading the visible content is the Loader, so a plain-text label is kept as the
  // explicit accessible name: the name does not change when the button starts loading.
  const loadingLabel = loading && typeof children === 'string' ? children : undefined;
  const ariaLabel = props['aria-label'] ?? loadingLabel;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled || loading) {
      event.preventDefault();
      return;
    }
    if (onClick) {
      onClick(event);
      return;
    }
    if (href) {
      push(href);
    }
  };

  return (
    <button
      type={type}
      className={cn(buttonClassName({ variant, size, block }), { [styles.fab]: fab })}
      disabled={disabled}
      aria-disabled={disabled || loading}
      aria-busy={loading}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      title={title}
      onClick={handleClick}
    >
      {loading ? (
        <Loader variant="inline" size="sm" />
      ) : (
        <ButtonContent
          icon={icon}
          iconName={iconName}
          iconTrailing={iconTrailing}
          size={size}
        >
          {children}
        </ButtonContent>
      )}
    </button>
  );
}

export interface ButtonLinkProps {
  readonly href: string;
  readonly children: React.ReactNode;
  readonly variant?: Exclude<ButtonVariant, 'session' | 'flow' | 'secondary-nav' | 'secondary-dismiss'>;
  readonly size?: ButtonSize;
  readonly iconName?: IconName;
  readonly iconTrailing?: boolean;
  readonly block?: boolean;
  /** Placement from the parent (a margin, say); the look stays the variant's. */
  readonly className?: string;
}

/** A link that looks like a button: navigation is a link, never a button that pushes a route. */
export function ButtonLink({
  href,
  children,
  variant = 'primary',
  size = 'md',
  iconName,
  iconTrailing = false,
  block = false,
  className,
}: ButtonLinkProps) {
  return (
    <Link href={href} className={cn(buttonClassName({ variant, size, block }), className)}>
      <ButtonContent iconName={iconName} iconTrailing={iconTrailing} size={size}>
        {children}
      </ButtonContent>
    </Link>
  );
}
