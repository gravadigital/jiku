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
 * One started before the navigation and answered after it even takes the address back to where it
 * was: the address asked is then asked once more. Going back in the history is the person's own
 * move, and forgets what was asked.
 */
interface Asked {
  readonly path: string;
  readonly from: string;
  readonly to: string;
  /** The address reached `to` at least once. */
  landed: boolean;
  /** `to` was asked again after the address went back to `from` by itself. */
  askedAgain: boolean;
}

let askedNow: Asked | null = null;
let mounted = 0;

if (typeof window !== 'undefined') {
  // Before the router answers the history move, so the address it lands on is the truth.
  window.addEventListener('popstate', () => {
    askedNow = null;
  });
}

const urlOf = (path: string, query: string) => (query ? `${path}?${query}` : path);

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
    const asked = askedNow;
    if (!asked) return;
    if (asked.path !== pathname) askedNow = null;
    else if (address === asked.to) asked.landed = true;
    else if (address !== asked.from) askedNow = null;
    else if (asked.landed && !asked.askedAgain) {
      // The address went back by itself (a Server Action answered late): ask once more.
      asked.askedAgain = true;
      router.replace(urlOf(asked.path, asked.to), { scroll: false });
    }
  }, [pathname, address, router]);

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
      askedNow =
        path === current.pathname
          ? { path, from: current.address, to: next, landed: false, askedAgain: false }
          : null;
      const url = urlOf(path, next);
      const scroll = options.scroll ?? false;
      if (options.replace) router.replace(url, { scroll });
      else router.push(url, { scroll });
    },
    [router]
  );

  return { pathname, params, latest, navigate };
}
