'use client';
import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { PillMenu } from '@/features/requirements/components/WorkKit/FormPieces';
import { Badge } from '@/shared/components/ui';
import { useUpdateObjective } from '../../hooks/useUpdateObjective';
import {
  TASK_STATE_FAMILY,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
  taskEditPayload,
  taskStateLabel,
} from '../../utils/taskDisplay';
import type { Objective } from '../../types/objective.types';

const OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));

/**
 * The state of a task in the listing, changed in place (kept by requirement 134). The change is
 * the complete task edit, so nothing else of the task is lost (TAR-07, TAR-08).
 */
export function TaskStateSelect({ objective }: { readonly objective: Objective }) {
  const [state, setState] = useState(objective.state);
  const { mutate } = useUpdateObjective();

  const change = (next: string) => {
    if (next === state || !objective.id) return;
    const previous = state;
    setState(next);
    mutate(
      { id: objective.id, payload: taskEditPayload(objective, { state: next }) },
      {
        onSuccess: () => toast.success(`Se cambió el estado de la tarea a ${taskStateLabel(next)}`),
        onError: () => {
          setState(previous);
          toast.error('Hubo un error al cambiar el estado');
        },
      }
    );
  };

  // tareas.html draws the state as `.pill.sm`: the pill is the button.
  return (
    <PillMenu
      label="Estado"
      current={taskStateLabel(state)}
      display={
        <Badge
          variant="state"
          size="sm"
          family={TASK_STATE_FAMILY[state] ?? 'neutral'}
          label={taskStateLabel(state)}
        />
      }
      options={OPTIONS}
      value={state}
      onChange={change}
    />
  );
}
