import React from 'react';
import type { Crumb } from '@/shared/components/ui/Breadcrumbs';

/**
 * The topbar draws the crumbs a page sets with `PageCrumbs` (requirement 134). Outside the shell
 * it draws nothing, so the tests render them where the view sets them, as the topbar would: a
 * «Ruta» navigation whose last crumb is the current page.
 */
export function PageCrumbsMock({ crumbs }: { readonly crumbs: readonly Crumb[] }) {
  return (
    <nav aria-label="Ruta">
      <ol>
        {crumbs.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`}>
            {crumb.href ? (
              <a href={crumb.href}>{crumb.label}</a>
            ) : (
              <span aria-current={index === crumbs.length - 1 ? 'page' : undefined}>
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
