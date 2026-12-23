'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * The query of the address a listing asked for last, until the address moves (LIS-04, requirement
 * 786). A navigation of the App Router lands asynchronously: a second change made before it lands
 * (an order, then the page size, maybe from another part of the screen) must start from the first
 * one, not from the address it is leaving. Every listing of a screen that writes its state in the
 * address builds its next state from `latest()` and navigates with `navigate`.
 *
 * What was asked is only the base of the next change: the screen keeps rendering (and reading the
 * api) from the address. Rendering it before the navigation lands would start Server Actions, and
 * a Server Action that answers while a navigation is pending makes the router drop that navigation.
 */
interface Asked {
  readonly path: string;
  readonly from: string;
  readonly to: string;
}

let askedNow: Asked | null = null;
let mounted = 0;

/** Forgets what was asked: for the unit tests, which share this module across their cases. */
export function resetPendingAddress(): void {
  askedNow = null;
  mounted = 0;
}

export function usePendingAddress() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const address = searchParams?.toString() ?? '';
  const where = useRef({ pathname, address });

  useEffect(() => {
    where.current = { pathname, address };
    // Once the address moves, it is the truth again: coming back to it later (back) reads it.
    if (askedNow && (askedNow.path !== pathname || askedNow.from !== address)) askedNow = null;
  }, [pathname, address]);

  useEffect(() => {
    mounted += 1;
    return () => {
      mounted -= 1;
      // The screen is gone: nothing it asked is pending any more. Checked after the commit, because
      // a refresh of the page that answers a Server Action remounts its listings in one commit, all
      // the unmounts before the mounts, while the navigation asked may still be pending.
      setTimeout(() => {
        if (mounted === 0) askedNow = null;
      }, 0);
    };
  }, []);

  const params = useMemo(() => new URLSearchParams(address), [address]);

  /** The query to build the next change from: what was asked last, or the address. */
  const latest = useCallback((): URLSearchParams => {
    const { pathname: path, address: from } = where.current;
    const pending = askedNow !== null && askedNow.path === path && askedNow.from === from;
    return new URLSearchParams(pending ? askedNow!.to : from);
  }, []);

  /** Goes to `pathname?{next}` (or `pathname`), remembering it until the address moves. */
  const navigate = useCallback(
    (
      next: string,
      options: {
        readonly replace?: boolean;
        readonly path?: string;
        readonly scroll?: boolean;
      } = {}
    ) => {
      const current = where.current;
      const path = options.path ?? current.pathname;
      if (path === current.pathname) askedNow = { path, from: current.address, to: next };
      const url = next ? `${path}?${next}` : path;
      const scroll = options.scroll ?? false;
      if (options.replace) router.replace(url, { scroll });
      else router.push(url, { scroll });
    },
    [router]
  );

  return { pathname, params, latest, navigate };
}
