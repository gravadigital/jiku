'use client';

import { Button, Modal } from '@/shared/components/ui';
import styles from './CloseOpenTasksDialog.module.scss';

interface CloseOpenTasksDialogProps {
  open: boolean;
  openTasks: number;
  /** The state the requirement is moving to: `resuelto` or `cancelado`. */
  targetState: string | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * #357 · POR-18: a team member resolves or cancels a requirement that still has open tasks.
 * «Cerrar tareas y continuar» repeats the change closing them; «Cancelar» leaves the requirement
 * in its state.
 */
export function CloseOpenTasksDialog({
  open,
  openTasks,
  targetState,
  onConfirm,
  onCancel,
}: CloseOpenTasksDialogProps) {
  const cancelling = targetState === 'cancelado';
  const one = openTasks === 1;
  return (
    // The modal is a portal, but React events still bubble to the row or card that renders it:
    // a click inside must not open the requirement.
    <div className={styles.contents} onClick={(e) => e.stopPropagation()}>
      <Modal
        isOpen={open}
        onClose={onCancel}
        title={cancelling ? 'Cancelar el requisito' : 'Resolver el requisito'}
        footer={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={onCancel}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={onConfirm}>
              Cerrar tareas y continuar
            </Button>
          </div>
        }
      >
        <p className={styles.body}>
          {`El requisito tiene ${one ? '1 tarea abierta' : `${openTasks} tareas abiertas`}. Si continuás, ${
            one ? 'pasa' : 'pasan'
          } a ${cancelling ? 'cancelada' : 'finalizada'}${one ? '' : 's'} junto con el requisito.`}
        </p>
      </Modal>
    </div>
  );
}
