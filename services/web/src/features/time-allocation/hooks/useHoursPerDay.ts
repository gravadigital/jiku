'use client';

import { useQuery } from '@tanstack/react-query';
import { getHoursPerDay } from '../services/timeAllocationApi';

export const useHoursPerDay = ({ enabled = true }: { readonly enabled?: boolean } = {}) => {
  return useQuery({
    enabled,
    queryFn: () => getHoursPerDay(),
    queryKey: ['settings', 'hours-per-day'],
  });
};
