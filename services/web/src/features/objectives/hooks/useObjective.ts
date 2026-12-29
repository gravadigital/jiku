'use client';

import { useQuery } from '@tanstack/react-query';
import { getObjectiveById } from '../services/objectivesApi';
import type { Objective } from '../types/objective.types';

interface UseObjectiveOptions {
  id: number;
  enabled?: boolean;
  /** The task the server page already read: the detail starts from it (requirement 134). */
  initialData?: Objective;
}

export const useObjective = ({ id, enabled = true, initialData }: UseObjectiveOptions) => {
  return useQuery({
    enabled: enabled && Boolean(id),
    queryFn: () => getObjectiveById(id),
    queryKey: ['objective', id],
    initialData,
  });
};
