'use client';

import { useQuery } from '@tanstack/react-query';
import { getClientOpenRequirements } from '../services/clientsApi';

/** The open requirements of an actor's projects (CLI-14). */
export const useClientOpenRequirements = (clientId: number) =>
  useQuery({
    queryKey: ['requirements', 'client-open', clientId],
    queryFn: () => getClientOpenRequirements(clientId),
    enabled: Boolean(clientId),
  });
