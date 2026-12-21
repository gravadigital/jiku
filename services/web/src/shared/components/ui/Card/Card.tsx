import React, { ElementType } from 'react';
import Link from 'next/link';
import { cn } from '@/shared/utils/cn';
import { Badge, type BadgeFamily, type BadgeGlyph } from '../Badge';
import styles from './Card.module.scss';

type CardVariant = 'project' | 'task' | 'task-overdue' | 'panel' | 'metric';

/** `.card` (24px), `.card.tight` (16px), `.card.flush` (0: a table or list to the edges). */
export type CardPadding = 'default' | 'tight' | 'flush';

interface CardStatus {
  readonly family: BadgeFamily;
  readonly label: string;
}

interface CardMetric {
  readonly label: string;
  readonly value: string;
  readonly overdue?: boolean;
}

interface CardTag {
  readonly label: string;
  readonly family?: BadgeFamily;
  /** Forma del glifo de la etiqueta: cuadrado (clasificación) o círculo (prioridad). */
  readonly glyph?: BadgeGlyph;
}

interface CardProps {
  readonly variant?: CardVariant;
  readonly title?: string;
  /** Si está presente, la tarjeta es navegable: el título es el único destino accesible. */
  readonly href?: string;
  readonly status?: CardStatus;
  readonly tags?: CardTag[];
  readonly metrics?: CardMetric[];
  /**
   * Destaca una tarjeta `metric`: fondo azul oscuro y cifra en verde agua. El handoff pide UNA
   * sola destacada por fila (la primera), así que es una prop del consumidor y no una variant
   * nueva — el set de variants del DS sigue cerrado en cinco.
   */
  readonly emphasis?: boolean;
  /** Nivel del heading del título. El consumidor lo elige según la vista. */
  readonly headingLevel?: 'h2' | 'h3' | 'h4';
  readonly children?: React.ReactNode;
  readonly header?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly padding?: CardPadding;
  /** Renders a `<section>` with this accessible name instead of a plain `<div>`. */
  readonly ariaLabel?: string;
}

export function Card(props: CardProps) {
  const {
    variant = 'panel',
    title,
    href,
    status,
    tags,
    metrics,
    emphasis = false,
    headingLevel = 'h3',
    children,
    header,
    footer,
    padding = 'default',
    ariaLabel,
  } = props;

  const Heading = headingLevel as ElementType;
  const isOverdue = variant === 'task-overdue' || Boolean(metrics?.some((metric) => metric.overdue));

  const Container = (ariaLabel ? 'section' : 'div') as ElementType;

  return (
    <Container
      aria-label={ariaLabel}
      className={cn(styles.card, styles[toCamel(variant)], {
        [styles.metricEmphasis]: emphasis && variant === 'metric',
        [styles.tight]: padding === 'tight',
        [styles.flush]: padding === 'flush',
      })}
    >
      {(header || status) && (
        <div className={styles.header}>
          {header}
          {status && <Badge variant="state" family={status.family} label={status.label} />}
        </div>
      )}
      {title && (
        <Heading className={styles.title}>
          {href ? (
            <Link href={href} className={styles.titleLink}>
              {title}
            </Link>
          ) : (
            title
          )}
        </Heading>
      )}
      {children && <div className={styles.body}>{children}</div>}
      {tags && tags.length > 0 && (
        <div className={styles.tags}>
          {tags.map((tag) => (
            <Badge
              key={tag.label}
              variant="card-tag"
              family={tag.family}
              label={tag.label}
              glyph={tag.glyph}
            />
          ))}
        </div>
      )}
      {variant === 'metric' && metrics && metrics.length > 0 && (
        <div className={styles.metricDisplay}>
          <span className={styles.metricValue}>{metrics[0].value}</span>
          <span className={styles.metricLabel}>{metrics[0].label}</span>
        </div>
      )}
      {variant !== 'metric' && metrics && metrics.length > 0 && (
        <div className={cn(styles.footer, { [styles.overdue]: isOverdue })}>
          {metrics.map((metric) => (
            <span
              key={metric.label}
              className={cn(styles.metric, { [styles.metricOverdue]: Boolean(metric.overdue) })}
            >
              {metric.value}
            </span>
          ))}
        </div>
      )}
      {footer}
    </Container>
  );
}

function toCamel(variant: CardVariant): string {
  return variant.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}
