'use client';

import { useCallback, useState } from 'react';
import { ConfirmDialog } from '@/shared/components/ui';
import type { UpdateRequirementPayload } from '../../types/requirement.types';

interface CloseOpenTasksDialogProps {
  readonly open: boolean;
  readonly openTasks: number;
  /** The state the requirement is moving to: `resuelto` or `cancelado`. */
  readonly targetState: string | undefined;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** «1 tarea abierta» / «3 tareas abiertas». */
function openTasksText(count: number): string {
  return count === 1 ? '1 tarea abierta' : `${count} tareas abiertas`;
}

/**
 * Requirement 357 · REQ-40 / POR-18: resolving or cancelling a requirement that still has open tasks asks
 * first. «Cerrar tareas y continuar» repeats the change with `closeOpenTasks`; «Cancelar» leaves
 * the requirement in its state.
 */
export function CloseOpenTasksDialog({
  open,
  openTasks,
  targetState,
  onConfirm,
  onCancel,
}: CloseOpenTasksDialogProps) {
  const cancelling = targetState === 'cancelado';
  return (
    <ConfirmDialog
      open={open}
      title={cancelling ? 'Cancelar el requisito' : 'Resolver el requisito'}
      body={`El requisito tiene ${openTasksText(openTasks)}. Si continuás, ${
        openTasks === 1 ? 'pasa' : 'pasan'
      } a ${cancelling ? 'cancelada' : 'finalizada'}${openTasks === 1 ? '' : 's'} junto con el requisito.`}
      confirmLabel="Cerrar tareas y continuar"
      cancelLabel="Cancelar"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

interface PendingClose {
  payload: UpdateRequirementPayload;
  openTasks: number;
  resend: (payload: UpdateRequirementPayload) => void;
}

/**
 * Holds the change the api refused with `requirement_has_open_tasks` (REQ-E20) and, on confirm,
 * sends it again through `resend` with `closeOpenTasks: true`.
 */
export function useCloseOpenTasksConfirmation() {
  const [pending, setPending] = useState<PendingClose | null>(null);

  const ask = useCallback(
    (
      payload: UpdateRequirementPayload,
      openTasks: number,
      resend: (payload: UpdateRequirementPayload) => void
    ) => {
      setPending({ payload, openTasks, resend });
    },
    []
  );

  const confirm = useCallback(() => {
    if (!pending) return;
    setPending(null);
    pending.resend({ ...pending.payload, closeOpenTasks: true });
  }, [pending]);

  const cancel = useCallback(() => setPending(null), []);

  const dialog = (
    <CloseOpenTasksDialog
      open={pending !== null}
      openTasks={pending?.openTasks ?? 0}
      targetState={pending?.payload.state}
      onConfirm={confirm}
      onCancel={cancel}
    />
  );

  return { ask, dialog };
}
