import React from 'react';
import { cn } from '@/shared/utils/cn';
import { Button, type ButtonProps } from '../Button';
import styles from './EmptyState.module.scss';

type EmptyStateVariant = 'list' | 'filtered' | 'scoped';

interface EmptyStateProps {
  /**
   * `list`: listado sin elementos, invita a crear. `filtered`: filtro sin resultados,
   * invita a cambiar el filtro, nunca a crear. `scoped`: sin datos para un recorte
   * temporal. Solo `list` puede llevar `action`.
   */
  readonly variant?: EmptyStateVariant;
  /** Texto visible, requerido. Negativa neutra, en presente, sin disculpas. */
  readonly message: string;
  /** Acción de alta. Se ignora si `variant` no es `"list"`. */
  readonly action?: ButtonProps;
  /** Heading of the empty state (`.h4`), with the message as its caption. */
  readonly title?: string;
  /**
   * The way out of a state with no results, in any variant (requirement 134: «Ninguna tarea
   * coincide · Limpiar filtros y búsqueda»). Never a creation: that is `action`.
   */
  readonly exit?: { readonly label: string; readonly onClick: () => void };
}

const VARIANT_CLASS: Record<EmptyStateVariant, string> = {
  list: styles.list,
  filtered: styles.filtered,
  scoped: styles.scoped,
};

export function EmptyState({ variant = 'list', message, action, title, exit }: EmptyStateProps) {
  const showAction = variant === 'list' && Boolean(action);

  return (
    <div
      className={cn(styles.container, VARIANT_CLASS[variant])}
      aria-live={variant === 'filtered' ? 'polite' : undefined}
    >
      {title && <p className={styles.title}>{title}</p>}
      <p className={cn(styles.message, { [styles.caption]: Boolean(title) })}>{message}</p>
      {showAction && action && <Button size="sm" {...action} />}
      {exit && (
        <Button variant="tertiary" size="sm" onClick={exit.onClick}>
          {exit.label}
        </Button>
      )}
    </div>
  );
}
