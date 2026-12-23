'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * The query of the address a listing asked for last, until the address moves (LIS-04, requirement
 * 786). A navigation of the App Router lands asynchronously: a second change made before it lands
 * (an order, then the page size, maybe from another part of the screen) must start from the first
 * one, not from the address it is leaving. Every listing of a screen that writes its state in the
 * address reads it here and navigates with `navigate`, so they all see what was asked.
 */
interface Asked {
  readonly path: string;
  readonly from: string;
  readonly to: string;
}

let askedNow: Asked | null = null;
const listeners = new Set<() => void>();

function setAsked(next: Asked | null) {
  askedNow = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // The screen is gone: nothing it asked is pending any more.
    if (listeners.size === 0) askedNow = null;
  };
}

const read = () => askedNow;
const readOnServer = () => null;

export function usePendingAddress() {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const address = searchParams?.toString() ?? '';
  const asked = useSyncExternalStore(subscribe, read, readOnServer);
  const pending = asked !== null && asked.path === pathname && asked.from === address;
  const query = pending ? asked.to : address;

  // Once the address moves, it is the truth again: coming back to it later (back) reads it.
  useEffect(() => {
    if (asked && (asked.path !== pathname || asked.from !== address)) setAsked(null);
  }, [asked, address, pathname]);

  const params = useMemo(() => new URLSearchParams(query), [query]);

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
      const path = options.path ?? pathname;
      if (path === pathname) setAsked({ path, from: address, to: next });
      const url = next ? `${path}?${next}` : path;
      const scroll = options.scroll ?? false;
      if (options.replace) router.replace(url, { scroll });
      else router.push(url, { scroll });
    },
    [address, pathname, router]
  );

  return { pathname, params, query, navigate };
}
