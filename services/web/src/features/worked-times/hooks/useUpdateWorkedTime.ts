'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateWorkedTime } from '../services/workedTimesApi';
import type { UpdateWorkedTimePayload } from '../types/worked-time.types';

/** Edits a worked time (HOR-22); refreshes the day's list and the day selector's range. */
export const useUpdateWorkedTime = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateWorkedTimePayload }) =>
      updateWorkedTime(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['worked-times'] });
    },
  });
};
