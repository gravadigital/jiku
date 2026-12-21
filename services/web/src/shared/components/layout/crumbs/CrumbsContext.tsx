'use client';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { defaultCrumbs } from './default-crumbs';
import type { Crumb } from '@/shared/components/ui/Breadcrumbs';

interface PageCrumbsState {
  readonly pathname: string;
  readonly crumbs: readonly Crumb[];
}

interface CrumbsContextValue {
  readonly crumbs: readonly Crumb[];
  readonly setPageCrumbs: (state: PageCrumbsState | null) => void;
}

const CrumbsContext = createContext<CrumbsContextValue | null>(null);

/**
 * Holds the crumbs of the topbar (ACC-20): the ones the current page set with `PageCrumbs` /
 * `usePageCrumbs`, or the default ones of its route. The page's crumbs only apply on the route
 * that set them, so a page that does not set any never shows the previous page's.
 */
export function CrumbsProvider({ children }: { readonly children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const [pageCrumbs, setPageCrumbs] = useState<PageCrumbsState | null>(null);
  const crumbs =
    pageCrumbs && pageCrumbs.pathname === pathname ? pageCrumbs.crumbs : defaultCrumbs(pathname);
  const value = useMemo(() => ({ crumbs, setPageCrumbs }), [crumbs]);
  return <CrumbsContext.Provider value={value}>{children}</CrumbsContext.Provider>;
}

/** The crumbs the topbar draws. */
export function useCrumbs(): readonly Crumb[] {
  return useContext(CrumbsContext)?.crumbs ?? [];
}

/**
 * Sets the crumbs of the current page, replacing the default ones of its route; for instance,
 * the project's name instead of its id. Outside the shell it does nothing.
 */
export function usePageCrumbs(crumbs: readonly Crumb[] | null | undefined): void {
  const context = useContext(CrumbsContext);
  const pathname = usePathname() ?? '';
  const setPageCrumbs = context?.setPageCrumbs;
  const key = crumbs ? JSON.stringify(crumbs) : null;

  useEffect(() => {
    if (!setPageCrumbs || key === null) return undefined;
    setPageCrumbs({ pathname, crumbs: JSON.parse(key) as Crumb[] });
    return () => setPageCrumbs(null);
  }, [setPageCrumbs, pathname, key]);
}

/** `usePageCrumbs` as a component, for server pages: `<PageCrumbs crumbs={[…]} />`. */
export function PageCrumbs({ crumbs }: { readonly crumbs: readonly Crumb[] }) {
  usePageCrumbs(crumbs);
  return null;
}
