import { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { requirementsApi } from '../services/requirementsApi';
import type { ApiError } from '@/lib/axios';
import { showToast } from '@/shared/components/ui/Toast/Toast';
import type { Requirement, UpdateOpusRequirementPayload } from '../types/requirement.types';

interface UpdateVariables {
  requirementId: number;
  payload: UpdateOpusRequirementPayload;
}

/**
 * #357 · REQ-E20: the api refused the change because the requirement has open tasks; the error
 * (the `ApiError` of `src/lib/axios.ts`) says how many.
 */
export function openTasksOf(error: unknown): number | null {
  const apiError = error as Partial<ApiError> | null;
  if (apiError?.code === 'requirement_has_open_tasks' && typeof apiError.openTasks === 'number') {
    return apiError.openTasks;
  }
  return null;
}

export function useUpdateRequirement(_projectId: number) {
  const queryClient = useQueryClient();
  // #357 · POR-18: the change waiting for «Cerrar tareas y continuar».
  const [pending, setPending] = useState<(UpdateVariables & { openTasks: number }) | null>(null);

  const mutation = useMutation({
    mutationFn: ({ requirementId, payload }: UpdateVariables) =>
      requirementsApi.updateRequirement(requirementId, payload),

    onSuccess: (updatedRequirement: Requirement) => {
      showToast('Requisito actualizado correctamente', 'success');
      queryClient.invalidateQueries({ queryKey: ['requirement', updatedRequirement.id] });
      queryClient.invalidateQueries({
        queryKey: ['requirements', updatedRequirement.projectId, 'byStatus'],
      });
    },

    onError: (error, variables) => {
      const openTasks = openTasksOf(error);
      if (openTasks !== null && !variables.payload.closeOpenTasks) {
        setPending({ ...variables, openTasks });
        return;
      }
      if (variables.payload.state !== undefined) {
        showToast('Error al actualizar el estado');
      } else {
        showToast('Error al actualizar la prioridad');
      }
    },
  });

  const { mutate } = mutation;
  const confirm = useCallback(() => {
    if (!pending) return;
    setPending(null);
    mutate({
      requirementId: pending.requirementId,
      payload: { ...pending.payload, closeOpenTasks: true },
    });
  }, [pending, mutate]);
  const cancel = useCallback(() => setPending(null), []);

  return {
    ...mutation,
    /** Props for `CloseOpenTasksDialog`. */
    closeOpenTasks: {
      open: pending !== null,
      openTasks: pending?.openTasks ?? 0,
      targetState: pending?.payload.state,
      onConfirm: confirm,
      onCancel: cancel,
    },
  };
}
