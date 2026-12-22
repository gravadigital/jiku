'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateUnworkedTime } from '../services/unworkedTimesApi';
import { unwrap } from '../utils/actionResult';
import { SIDEBAR_HOURS_KEY } from './useSidebarHours';
import type { UnworkedTimeUpdate } from '../types/unworked-time.types';

/** Edits an absence (AUS-11); refreshes the day's list and the day selector's range. */
export const useUpdateUnworkedTime = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UnworkedTimeUpdate }) =>
      updateUnworkedTime(id, payload).then(unwrap),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['unworked-times'] });
      queryClient.invalidateQueries({ queryKey: ['unworked-times-report'] });
      // The sidebar's own hours (HOR-27).
      queryClient.invalidateQueries({ queryKey: SIDEBAR_HOURS_KEY });
    },
  });
};
