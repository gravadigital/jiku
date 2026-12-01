import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * `false` while the server renders and while React hydrates that markup; `true` from then on
 * (and from the first render of a component mounted by client navigation).
 *
 * Text computed from the current time ("hace 5 min") must wait for it: the server and the
 * browser read the clock at different moments, and if the minute changes in between React
 * throws hydration error 418 and redraws the whole tree.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
