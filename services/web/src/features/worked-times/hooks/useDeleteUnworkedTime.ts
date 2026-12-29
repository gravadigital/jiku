'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteUnworkedTime } from '../services/unworkedTimesApi';
import { SIDEBAR_HOURS_KEY } from './useSidebarHours';

export const useDeleteUnworkedTime = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => deleteUnworkedTime(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['unworked-times'] });
      queryClient.invalidateQueries({ queryKey: ['unworked-times-report'] });
      // The sidebar's own hours (HOR-27).
      queryClient.invalidateQueries({ queryKey: SIDEBAR_HOURS_KEY });
    },
  });
};
