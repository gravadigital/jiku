'use client';

import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getModules } from '../services/modulesApi';
import type { ModuleStatus } from '../types/module.types';

interface UseModulesOptions {
  enabled?: boolean;
}

export const useModules = ({ enabled = true }: UseModulesOptions = {}) => {
  return useQuery({
    queryKey: ['modules'],
    queryFn: getModules,
    refetchInterval: 60_000,
    enabled,
  });
};

export interface ModuleInfo {
  status: ModuleStatus;
  sharing: boolean;
  isKnown: boolean;
}

const noSubscription = () => () => {};

/**
 * `false` while React hydrates what the server rendered, `true` after (and on a client-only
 * mount). The server never has `GET /modules`; a screen streamed after the shell can hydrate when
 * the shell's sidebar already fetched it, and rendering the module then would not match the
 * server's HTML (React error 418: React throws the streamed screen away and renders it again).
 */
const useHydrated = () =>
  useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  );

/**
 * Estado de un módulo opcional. Mientras `GET /modules` carga o falla se comporta como
 * `not_installed` (P-3): no se muestra nada de documentación. Also while hydrating, as the server did.
 */
export const useModule = (name: string): ModuleInfo => {
  const { data, isLoading, isError } = useModules();
  const hydrated = useHydrated();

  if (!hydrated || isLoading || isError || !data) {
    return { status: 'not_installed', sharing: false, isKnown: false };
  }

  const entry = data.find((m) => m.module === name);
  return {
    status: entry?.status ?? 'not_installed',
    sharing: entry?.features?.sharing ?? false,
    isKnown: true,
  };
};
