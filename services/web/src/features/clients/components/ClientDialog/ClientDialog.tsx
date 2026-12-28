'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { Button, IconButton, Input, Loader } from '@/shared/components/ui';
import { useClient } from '../../hooks/useClient';
import { useCreateClient } from '../../hooks/useCreateClient';
import { useUpdateClient } from '../../hooks/useUpdateClient';
import { isActiveProject, plural } from '../../utils/clientList';
import styles from './ClientDialog.module.scss';
import type { Client } from '../../types/client.types';

/** `new`: «Nuevo actor»; a number: «Editar actor» of that actor. `null`: closed. */
export type ClientDialogTarget = 'new' | number | null;

interface ClientDialogProps {
  readonly target: ClientDialogTarget;
  readonly onClose: () => void;
}

interface Values {
  name: string;
  description: string;
}

const EMPTY: Values = { name: '', description: '' };

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: string } | null)?.message;
  return message || fallback;
}

/**
 * The one dialog of «Nuevo actor» and «Editar actor» (CLI-06, CLI-07), over the screen that opened
 * it: name (required) and description (markdown). Editing reads the actor first; while that read
 * has not answered, or if it failed, the dialog stays in «Cargando...» (CLI-E13).
 */
export function ClientDialog({ target, onClose }: ClientDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = target !== null;
  const editId = typeof target === 'number' ? target : 0;
  const { data: client, isSuccess } = useClient({ id: editId, enabled: editId > 0 });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const loading = editId > 0 && (!isSuccess || !client);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="client-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && (
        <ClientDialogContent
          // A new key per actor: the form starts from the values of the one being edited.
          key={editId > 0 ? `edit-${editId}-${loading ? 'loading' : 'ready'}` : 'new'}
          editId={editId}
          client={loading ? undefined : client}
          loading={loading}
          onClose={onClose}
        />
      )}
    </dialog>
  );
}

function ClientDialogContent({
  editId,
  client,
  loading,
  onClose,
}: {
  readonly editId: number;
  readonly client?: Client;
  readonly loading: boolean;
  readonly onClose: () => void;
}) {
  const isEdit = editId > 0;
  const initial = useMemo<Values>(
    () => (client ? { name: client.name, description: client.description || '' } : EMPTY),
    [client]
  );
  const [values, setValues] = useState<Values>(initial);
  const [error, setError] = useState<string | null>(null);
  const createClient = useCreateClient();
  const updateClient = useUpdateClient();
  const pending = createClient.isPending || updateClient.isPending;
  const errorId = useId();

  const activeProjects = client?.projects?.filter(isActiveProject).length ?? 0;
  const bodyRef = useRef<HTMLDivElement>(null);

  // The dialog opens with «Nombre» focused (`.input.focus` of actores-editar.html). After a tick:
  // `showModal()` runs after this effect and would move the focus to the close button.
  useEffect(() => {
    if (loading) return;
    const handle = setTimeout(() => bodyRef.current?.querySelector('input')?.focus(), 0);
    return () => clearTimeout(handle);
  }, [loading]);

  const submit = () => {
    setError(null);
    if (values.name === initial.name && values.description === initial.description) {
      setError('No hay cambios para guardar');
      return;
    }
    if (!values.name.trim()) {
      setError('El nombre es obligatorio');
      return;
    }
    const payload = { name: values.name.trim(), description: values.description.trim() };

    if (isEdit) {
      updateClient.mutate(
        { id: editId, payload },
        {
          onError: (err) => {
            toast.error(errorMessage(err, 'Hubo un error al editar el actor'));
          },
          onSuccess: () => {
            toast.success('Actor actualizado con éxito');
            onClose();
          },
        }
      );
      return;
    }
    createClient.mutate(payload, {
      onError: (err) => {
        toast.error(errorMessage(err, 'Hubo un error al crear el actor'));
      },
      onSuccess: () => {
        toast.success('Actor creado con éxito');
        onClose();
      },
    });
  };

  return (
    <div className={styles.content}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <h2 id="client-dialog-title" className={styles.title}>
            {isEdit ? 'Editar actor' : 'Nuevo actor'}
          </h2>
          {isEdit && client && (
            <span className={styles.subtitle}>
              {client.name} · {plural(activeProjects, 'proyecto activo', 'proyectos activos')}
            </span>
          )}
        </div>
        <IconButton icon="close" label="Cerrar" tone="bare" size="md" onClick={onClose} />
      </div>

      <div className={styles.body} ref={bodyRef}>
        {loading ? (
          <Loader label="Cargando..." />
        ) : (
          <>
            <Input
              label="Nombre"
              required
              value={values.name}
              placeholder="Nombre del actor"
              onChange={(name) => setValues((current) => ({ ...current, name }))}
            />
            <div className={styles.description}>
              <div className={styles.descriptionLabel} aria-hidden="true">
                <span>Descripción</span>
                <span className={styles.caption}>Admite markdown</span>
              </div>
              <Input
                variant="textarea"
                label="Descripción"
                hideLabel
                value={values.description}
                placeholder="Descripción del actor"
                onChange={(description) => setValues((current) => ({ ...current, description }))}
              />
            </div>
            {error && (
              <p id={errorId} className={styles.error} role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>

      <div className={styles.footer}>
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={submit} loading={pending} disabled={loading} ariaDescribedBy={error ? errorId : undefined}>
          {isEdit ? 'Guardar cambios' : 'Crear actor'}
        </Button>
      </div>
    </div>
  );
}
