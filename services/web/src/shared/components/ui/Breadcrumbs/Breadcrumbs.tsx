import React from 'react';
import Link from 'next/link';
import { cn } from '@/shared/utils/cn';
import styles from './Breadcrumbs.module.scss';

export interface Crumb {
  readonly label: string;
  /** Without `href` the crumb is plain text (a group such as «Tiempo»). */
  readonly href?: string;
  /** Identifiers (`#24`) in mono. */
  readonly mono?: boolean;
}

export interface BreadcrumbsProps {
  readonly crumbs: readonly Crumb[];
  readonly className?: string;
}

/**
 * `.crumbs` of the design package (ACC-20): every segment before the last links to its screen;
 * the last one is the current page, in the title colour. When the route does not fit, the
 * segments before the last are shortened with «…» first (each keeps its whole label as `title`),
 * and the last one is cut with «…» only once they are at their shortest (incidencia 810).
 */
export function Breadcrumbs({ crumbs, className }: BreadcrumbsProps) {
  if (crumbs.length === 0) return null;
  // How many segments come before the current page: the CSS keeps room for each of them.
  const before = { '--crumbs-before': crumbs.length - 1 } as React.CSSProperties;
  return (
    <nav aria-label="Ruta" className={cn(styles.crumbs, className)}>
      <ol className={styles.list} style={before}>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li
              key={`${crumb.label}-${index}`}
              className={cn(styles.item, { [styles.current]: isLast })}
            >
              {index > 0 && (
                <span className={styles.sep} aria-hidden="true">
                  /
                </span>
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className={cn(styles.last, { [styles.mono]: !!crumb.mono })}
                  title={crumb.label}
                >
                  {crumb.label}
                </span>
              ) : crumb.href ? (
                <Link
                  href={crumb.href}
                  className={cn(styles.label, styles.link, { [styles.mono]: !!crumb.mono })}
                  title={crumb.label}
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className={cn(styles.label, { [styles.mono]: !!crumb.mono })}
                  title={crumb.label}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
