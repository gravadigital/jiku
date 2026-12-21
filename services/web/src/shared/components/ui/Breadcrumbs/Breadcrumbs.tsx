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
 * the last one is the current page, in the title colour, cut with «…» when it does not fit.
 */
export function Breadcrumbs({ crumbs, className }: BreadcrumbsProps) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label="Ruta" className={cn(styles.crumbs, className)}>
      <ol className={styles.list}>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className={cn(styles.item, { [styles.current]: isLast })}>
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
                <Link href={crumb.href} className={cn(styles.link, { [styles.mono]: !!crumb.mono })}>
                  {crumb.label}
                </Link>
              ) : (
                <span className={cn({ [styles.mono]: !!crumb.mono })}>{crumb.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
